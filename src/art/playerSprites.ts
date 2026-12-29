import { Texture } from 'pixi.js';
import { PALETTE } from '../engine/palette.ts';
import { RgbaGrid } from './rgbaGrid.ts';
import type { RawImageAtlas } from './spriteLoader.ts';

export type FacingDir = 'SE' | 'SW' | 'NE' | 'NW';
export type PlayerAnimState = 'idle' | 'walk' | 'run' | 'attack' | 'tool' | 'dodge' | 'parry' | 'fish' | 'ride' | 'row';
export type PlayerToolAnimKind = 'axe' | 'pickaxe' | 'hammer' | 'hoe' | 'watering_can';
export type PlayerSwordVisualTier = 'rustic' | 'iron' | 'steel' | 'silver' | 'runic';

export const PLAYER_CELL_SIZE = 80;
export const PLAYER_ANCHOR_X = 40 / 80;
export const PLAYER_ANCHOR_Y = 66 / 80;

export interface PlayerTextureSet {
  idle: Record<FacingDir, Texture[]>;
  idleBlink: Record<FacingDir, Texture>;
  walk: Record<FacingDir, Texture[]>;
  run: Record<FacingDir, Texture[]>;
  attack: Record<FacingDir, Texture[]>;
  attackByTier: Record<PlayerSwordVisualTier, Record<FacingDir, Texture[]>>;
  tool: Record<FacingDir, Texture[]>;
  toolByKind: Record<PlayerToolAnimKind, Record<FacingDir, Texture[]>>;
  dodge: Record<FacingDir, Texture[]>;
  parry: Record<FacingDir, Texture[]>;
  fish: Record<FacingDir, Texture[]>;
  ride: Record<FacingDir, Texture[]>;
  row: Record<FacingDir, Texture[]>;
}

export interface WarpPose {
  /** Whole-body vertical bob (negative = up, positive = squash down) */
  bobY: number;
  /** Whole-body horizontal shift */
  shiftX: number;
  /** Continuous forward torso shear from waist (y=44) up to shoulders (y=24) — zero tears! */
  leanX: number;
  /** Subtle chest squash/stretch in pixels (-1..+1) */
  torsoSquash: number;
  /** Left leg boot horizontal stride at y=58 (linearly interpolates to 0 at hip y=44 -> ZERO hip gap!) */
  leftFootX: number;
  /** Left leg boot vertical lift at y=58 (negative = lifted) */
  leftFootY: number;
  /** Right leg boot horizontal stride at y=58 (0 at hip y=44 -> ZERO hip gap!) */
  rightFootX: number;
  /** Right leg boot vertical lift at y=58 */
  rightFootY: number;
  /** Natural eye blink on SE/SW */
  blink?: boolean;
  /** Hide resting hip sword during active weapon/tool swings */
  hideHipSword?: boolean;
  /** Action VFX overlay */
  action?:
    | 'none'
    | 'sword_0'
    | 'sword_1'
    | 'sword_2'
    | 'sword_3'
    | 'tool_0'
    | 'tool_1'
    | 'tool_2'
    | 'tool_3'
    | 'dodge_1'
    | 'dodge_2'
    | 'parry_0'
    | 'parry_1'
    | 'fish_0'
    | 'fish_1'
    | 'fish_2'
    | 'fish_3'
    | 'row_0'
    | 'row_1';
  /** Optional tool visual when action starts with `tool_` */
  toolVisual?: PlayerToolAnimKind;
  /** Optional sword tier visual when action starts with `sword_` */
  swordVisual?: PlayerSwordVisualTier;
  shadowRx?: number;
  shadowAlpha?: number;
}

const BASE_POSE: WarpPose = {
  bobY: 0,
  shiftX: 0,
  leanX: 0,
  torsoSquash: 0,
  leftFootX: 0,
  leftFootY: 0,
  rightFootX: 0,
  rightFootY: 0,
  action: 'none',
};

function wp(o: Partial<WarpPose>): WarpPose {
  return { ...BASE_POSE, ...o };
}

/**
 * Pure zero-DOM continuous inverse-warp animator operating DIRECTLY on the real
 * concept-art PNG pixel data (`hero_se.png` & `hero_ne.png`, 64x64).
 *
 * Because every joint uses continuous inverse mapping (dx(hip) = 0 -> dx(boot) = strideX),
 * limbs NEVER detach or open transparent gaps, while preserving 100% of our exact
 * concept-art pixel fidelity (face, hair, cobalt tunic, leather backpack, boots)!
 */
export function warpRealHeroGrid(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  facing: 'SE' | 'NE',
  mirror: boolean,
  pose: WarpPose,
): RgbaGrid {
  const isSE = facing === 'SE';
  const body = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  const ox = 8; // centers 64x64 inside 80x80
  const oy = 8;

  const hipY = 44; // Exact hip-to-tunic seam in hero_se.png & hero_ne.png!
  const footY = 58; // Grounded boot bottom in 64x64
  const neckY = 24; // Exact chin/collar seam
  const legSplitX = isSE ? 33.5 : 31.5; // Exact gap between left & right legs per turnaround view

  const sampleSrc = (sx: number, sy: number): [number, number, number, number] => {
    const ix = Math.round(sx);
    const iy = Math.round(sy);
    if (ix < 0 || iy < 0 || ix >= srcW || iy >= srcH) return [0, 0, 0, 0];
    // Mask out resting hip sword blade when swinging active sword or tool
    if (pose.hideHipSword) {
      if (isSE && ix >= 17 && ix <= 25 && iy >= 42 && iy <= 49) return [0, 0, 0, 0];
      if (!isSE && ix >= 17 && ix <= 24 && iy >= 43 && iy <= 49) return [0, 0, 0, 0];
    }
    const i = (iy * srcW + ix) * 4;
    return [srcData[i], srcData[i + 1], srcData[i + 2], srcData[i + 3]];
  };

  // Continuous inverse-mapped pixel warp -> mathematically impossible to tear gaps!
  for (let dy = 0; dy < PLAYER_CELL_SIZE; dy++) {
    for (let dx = 0; dx < PLAYER_CELL_SIZE; dx++) {
      // Convert 80x80 dst coords to 64x64 local coords
      const lx = dx - ox - pose.shiftX;
      const ly = dy - oy;

      let sx = lx;
      let sy = ly;

      const hipDstY = hipY + pose.bobY + pose.torsoSquash;
      const neckDstY = neckY + pose.bobY;

      if (ly <= neckDstY) {
        // 1. HEAD: 100% RIGID (zero distortion to our hand-polished eyes, face, and messy hair!)
        sx = lx - pose.leanX;
        sy = ly - pose.bobY;
      } else if (ly <= hipDstY || (ly <= 50 && lx < 25)) {
        // 2. TORSO, BACKPACK & HANGING HIP SWORD (y<=50, x<25): continuous torso shear — never clips boots below y=50!
        const t = Math.max(0, Math.min(1, (ly - neckDstY) / Math.max(1, hipDstY - neckDstY)));
        sx = lx - pose.leanX * (1 - t);
        sy = ly <= hipDstY ? neckY + t * (hipY - neckY) : ly - pose.bobY - pose.torsoSquash;
      } else {
        // 3. LEGS: continuous shear from 0 at hip (locked 100% into tunic hem!) down to boot stride!
        // Evaluate which leg owns this pixel smoothly around x = legSplitX
        const isRight = lx >= legSplitX + (pose.rightFootX + pose.leftFootX) * 0.15;
        const footDx = isRight ? pose.rightFootX : pose.leftFootX;
        const footDy = isRight ? pose.rightFootY : pose.leftFootY;
        const footDstY = footY + footDy;

        if (ly > footDstY + 1) continue;
        const t = Math.max(0, Math.min(1, (ly - hipDstY) / Math.max(1, footDstY - hipDstY)));
        // Smooth ease-in shear so thighs stay firmly anchored inside tunic & boots swing naturally
        const shear = t * t * (3 - 2 * t);
        sx = lx - footDx * shear;
        sy = hipY + t * (footY - hipY);
        // Prevent sampling pixels from the opposite leg across the split line
        if (isRight && sx < legSplitX - 0.5) continue;
        if (!isRight && sx > legSplitX + 0.5) continue;
      }

      const [r, g, b, a] = sampleSrc(sx, sy);
      if (a >= 128) {
        const idx = (dy * PLAYER_CELL_SIZE + dx) * 4;
        body.data[idx] = r;
        body.data[idx + 1] = g;
        body.data[idx + 2] = b;
        body.data[idx + 3] = 255;
      }
    }
  }

  // Optional natural eye blink on our exact hand-polished SE eye pixels (34, 19..20) & (38, 19..20)!
  if (pose.blink && isSE) {
    const bx = ox + pose.shiftX + pose.leanX;
    const by = oy + pose.bobY;
    body.px(bx + 34, by + 19, '#F9C792');
    body.px(bx + 38, by + 19, '#F9C792');
    body.px(bx + 34, by + 20, '#C48A62');
    body.px(bx + 38, by + 20, '#C48A62');
  }

  // Attach crisp weapon/tool directly to the real sprite's hand socket during active swings!
  const handX = ox + (isSE ? 43 : 42) + pose.shiftX + Math.round(pose.leanX * 0.5);
  const handY = oy + (isSE ? 41 : 42) + pose.bobY;

  if (pose.action && pose.action.startsWith('sword_')) {
    const f = parseInt(pose.action.slice(6), 10);
    const tier = pose.swordVisual ?? 'rustic';
    const bladeMain =
      tier === 'runic'
        ? '#92C8C8'
        : tier === 'silver'
          ? PALETTE.ivory
          : tier === 'steel'
            ? '#ECEAD8'
            : tier === 'iron'
              ? PALETTE.plasterLight
              : PALETTE.plasterBase;
    const guardCol =
      tier === 'runic'
        ? '#528C94'
        : tier === 'silver'
          ? PALETTE.waterLight
          : PALETTE.amberBase;
    const drawSteelBlade = (x0: number, y0: number, x1: number, y1: number, bright: boolean) => {
      body.line(x0, y0 - 1, x1, y1 - 1, PALETTE.ink);
      body.line(x0, y0 + 1, x1, y1 + 1, PALETTE.ink);
      body.line(x0 - 1, y0, x1 - 1, y1, PALETTE.ink);
      body.line(x0 + 1, y0, x1 + 1, y1, PALETTE.ink);
      body.line(x0, y0, x1, y1, bright ? PALETTE.ivory : bladeMain);
      if (tier === 'runic' || tier === 'silver') {
        body.px(Math.round((x0 + x1) * 0.5), Math.round((y0 + y1) * 0.5), tier === 'runic' ? '#F6D878' : '#92C8C8');
      }
      body.rect(x0 - 1, y0 - 1, 3, 3, guardCol);
    };
    if (f === 0) {
      drawSteelBlade(handX - 18, handY - 2, handX - 27, handY - 12, false);
    } else if (f === 1) {
      drawSteelBlade(handX, handY, handX + 16, handY + (isSE ? 5 : -6), true);
    } else if (f === 2) {
      drawSteelBlade(handX, handY + 1, handX + 13, handY + (isSE ? 8 : 2), false);
    } else {
      drawSteelBlade(handX - 1, handY + 1, handX + 8, handY + 5, false);
    }
  } else if (pose.action && pose.action.startsWith('tool_')) {
    const f = parseInt(pose.action.slice(5), 10);
    const kind = pose.toolVisual ?? 'axe';
    const drawTool = (x0: number, y0: number, x1: number, y1: number, bdx: number, bdy: number) => {
      if (kind === 'watering_can') {
        // Rustic tin watering can tilted to pour crisp water droplets!
        const cx = x0 + (f === 1 || f === 2 ? 4 : 1);
        const cy = y0 + (f === 2 ? 2 : 0);
        body.rect(cx - 3, cy - 3, 9, 7, PALETTE.ink);
        body.rect(cx - 2, cy - 2, 7, 5, '#6E706C');
        body.rect(cx - 1, cy - 2, 5, 2, '#9E9C8E');
        body.rect(cx + 5, cy - 1, 4, 2, PALETTE.ink);
        body.rect(cx + 5, cy, 3, 1, '#9E9C8E');
        if (f === 1 || f === 2) {
          body.px(cx + 9, cy + 2, PALETTE.waterLight);
          body.px(cx + 10, cy + 4, PALETTE.ivory);
          body.px(cx + 8, cy + 5, PALETTE.waterBase);
          if (f === 2) {
            body.px(cx + 11, cy + 7, PALETTE.waterLight);
            body.px(cx + 9, cy + 8, PALETTE.ivory);
          }
        }
        return;
      }

      body.line(x0, y0 - 1, x1, y1 - 1, PALETTE.ink);
      body.line(x0, y0 + 1, x1, y1 + 1, PALETTE.ink);
      body.line(x0, y0, x1, y1, PALETTE.woodLight);
      const hx = x1 + bdx;
      const hy = y1 + bdy;
      if (kind === 'pickaxe') {
        // Curved double-pointed Highland mining pick
        body.rect(hx - 4, hy - 2, 9, 3, PALETTE.ink);
        body.rect(hx - 3, hy - 1, 7, 1, PALETTE.stoneMid);
        body.px(hx - 4, hy + 1, PALETTE.ink);
        body.px(hx + 4, hy + 1, PALETTE.plasterLight);
        body.px(hx + 5, hy + 1, PALETTE.ivory);
      } else if (kind === 'hammer') {
        // Blocky timber/iron carpenter mallet head
        body.rect(hx - 3, hy - 3, 8, 6, PALETTE.ink);
        body.rect(hx - 2, hy - 2, 6, 4, '#6E4E38');
        body.rect(hx - 2, hy - 2, 6, 1, '#A87B5E');
        body.rect(hx - 2, hy - 2, 1, 4, PALETTE.stoneLight);
        body.rect(hx + 3, hy - 2, 1, 4, PALETTE.stoneLight);
      } else if (kind === 'hoe') {
        // Slim flat angled garden hoe blade
        body.rect(hx - 1, hy - 2, 5, 6, PALETTE.ink);
        body.rect(hx, hy - 1, 3, 4, PALETTE.stoneMid);
        body.rect(hx + 1, hy + 2, 2, 2, PALETTE.plasterLight);
      } else {
        // Curved bearded Highland iron axe head with crisp dark outline
        body.rect(hx - 2, hy - 2, 6, 6, PALETTE.ink);
        body.rect(hx - 1, hy - 1, 4, 4, PALETTE.stoneMid);
        body.rect(hx + (bdx >= 0 ? 1 : -1), hy - 1, 2, 4, PALETTE.plasterLight);
        body.rect(hx + (bdx >= 0 ? 2 : -1), hy - 1, 1, 4, PALETTE.ivory);
      }
    };
    if (f === 0) {
      drawTool(handX + 1, handY - 5, handX + 5, handY - 23, 2, 0);
    } else if (f === 1) {
      drawTool(handX, handY - 2, handX + 14, handY - 8, 1, 2);
    } else if (f === 2) {
      drawTool(handX, handY + 2, handX + 14, handY + (isSE ? 11 : 6), 1, 2);
    } else {
      drawTool(handX, handY + 1, handX + 10, handY + 6, 1, 1);
    }
  } else if (pose.action === 'parry_0' || pose.action === 'parry_1') {
    // Braced defensive cross-chest sword guard
    const lift = pose.action === 'parry_1' ? -1 : 0;
    const gx = handX - 2;
    const gy = handY - 2 + lift;
    const tx = handX - 11;
    const ty = handY - 19 + lift;
    body.line(gx, gy - 1, tx, ty - 1, PALETTE.ink);
    body.line(gx, gy + 1, tx, ty + 1, PALETTE.ink);
    body.line(gx - 1, gy, tx - 1, ty, PALETTE.ink);
    body.line(gx + 1, gy, tx + 1, ty, PALETTE.ink);
    body.line(gx, gy, tx, ty, pose.action === 'parry_1' ? PALETTE.ivory : PALETTE.plasterLight);
    body.rect(gx - 3, gy - 1, 6, 3, PALETTE.amberBase);
  } else if (pose.action && pose.action.startsWith('fish_')) {
    // Carved ash fishing rod extending out with gentle tip flex
    const ff = parseInt(pose.action.slice(5), 10);
    const flexY = ff === 1 ? -1 : ff === 2 ? 1.5 : ff === 3 ? 0.5 : 0;
    const rx0 = handX - 1;
    const ry0 = handY;
    const rx1 = handX + 20;
    const ry1 = handY - 16 + Math.round(flexY * 2);
    body.line(rx0, ry0 - 1, rx1, ry1 - 1, PALETTE.ink);
    body.line(rx0, ry0 + 1, rx1, ry1 + 1, PALETTE.ink);
    body.line(rx0, ry0, rx1, ry1, PALETTE.woodLight);
    body.px(rx1, ry1, PALETTE.amberBase);
  } else if (pose.action === 'row_0' || pose.action === 'row_1') {
    // Seated wooden oar handle sweeping rhythmically
    const sweep = pose.action === 'row_0' ? -4 : 5;
    const ox0 = handX - 2;
    const oy0 = handY + 1;
    const ox1 = handX + 10 + sweep;
    const oy1 = handY + 10;
    body.line(ox0, oy0 - 1, ox1, oy1 - 1, PALETTE.ink);
    body.line(ox0, oy0 + 1, ox1, oy1 + 1, PALETTE.ink);
    body.line(ox0, oy0, ox1, oy1, PALETTE.woodLight);
  }

  // Compose final 80x80 frame: grounded shadow + cohesive warped hero + translucent slash/dodge VFX!
  const final = new RgbaGrid(PLAYER_CELL_SIZE, PLAYER_CELL_SIZE);
  final.ellipse(
    40 + Math.round(pose.shiftX * 0.5),
    66,
    pose.shadowRx ?? 12,
    4.2,
    PALETTE.ink,
    pose.shadowAlpha ?? 0.34,
  );
  final.blit(body, 0, 0);

  if (pose.action === 'sword_1') {
    const cx = handX + 1;
    const cy = handY + (isSE ? -2 : -5);
    const startDeg = isSE ? -75 : -110;
    const endDeg = isSE ? 58 : 24;
    for (let deg = startDeg; deg <= endDeg; deg += 3) {
      const rad = (deg * Math.PI) / 180;
      final.rect(Math.round(cx + Math.cos(rad) * 19), Math.round(cy + Math.sin(rad) * 12), 2, 2, PALETTE.ivory, 0.95);
      final.rect(Math.round(cx + Math.cos(rad) * 16), Math.round(cy + Math.sin(rad) * 10), 2, 2, PALETTE.waterLight, 0.78);
      final.px(Math.round(cx + Math.cos(rad) * 13), Math.round(cy + Math.sin(rad) * 8), PALETTE.cobaltBase, 0.55);
    }
  } else if (pose.action === 'sword_2') {
    final.px(handX + 16, handY - 5, PALETTE.ivory, 0.65);
    final.px(handX + 19, handY + 1, PALETTE.waterLight, 0.55);
    final.px(handX + 13, handY + 9, PALETTE.waterLight, 0.45);
  } else if (pose.action === 'tool_1') {
    for (let t = 0; t <= 9; t++) {
      const ax = Math.round(44 + Math.sin(t * 0.28) * 15);
      const ay = Math.round(20 + t * 3.4);
      final.rect(ax, ay, 2, 2, t > 5 ? PALETTE.ivory : PALETTE.plasterBase, 0.7);
    }
  } else if (pose.action === 'dodge_1' || pose.action === 'dodge_2') {
    final.rect(12, 35, 9, 1, PALETTE.ivory, 0.62);
    final.rect(9, 45, 12, 1, PALETTE.waterLight, 0.55);
    final.rect(14, 55, 8, 1, PALETTE.ivory, 0.48);
  }

  return mirror ? final.mirrorX() : final;
}

export const REAL_HERO_POSES = {
  idle: [
    wp({}),
    wp({ bobY: 0, torsoSquash: 1 }),
    wp({ bobY: 1, torsoSquash: 1 }),
    wp({ bobY: 0, torsoSquash: 0 }),
  ],
  idleBlink: wp({ blink: true }),

  // 6-frame cohesive walk stride — hips 100% locked into tunic, zero gaps!
  walk: [
    wp({ bobY: 0, leftFootX: 3, leftFootY: -1, rightFootX: -3, rightFootY: 0 }),
    wp({ bobY: 1, torsoSquash: 1, leftFootX: 1.5, leftFootY: 0, rightFootX: -1.5, rightFootY: 0 }),
    wp({ bobY: -1, leftFootX: 0, leftFootY: 0, rightFootX: 0.5, rightFootY: -2 }),
    wp({ bobY: 0, leftFootX: -3, leftFootY: 0, rightFootX: 3, rightFootY: -1 }),
    wp({ bobY: 1, torsoSquash: 1, leftFootX: -1.5, leftFootY: 0, rightFootX: 1.5, rightFootY: 0 }),
    wp({ bobY: -1, leftFootX: 0.5, leftFootY: -2, rightFootX: 0, rightFootY: 0 }),
  ],

  // 6-frame energetic sprint with continuous forward torso lean!
  run: [
    wp({ bobY: -1, leanX: 2, leftFootX: 5, leftFootY: -2, rightFootX: -4, rightFootY: -1, shadowRx: 11 }),
    wp({ bobY: 1, leanX: 2, torsoSquash: 1, leftFootX: 2, leftFootY: 0, rightFootX: -2, rightFootY: 0, shadowRx: 13 }),
    wp({ bobY: -2, leanX: 1, leftFootX: -1, leftFootY: 0, rightFootX: 1, rightFootY: -3, shadowRx: 10 }),
    wp({ bobY: -1, leanX: 2, leftFootX: -4, leftFootY: -1, rightFootX: 5, rightFootY: -2, shadowRx: 11 }),
    wp({ bobY: 1, leanX: 2, torsoSquash: 1, leftFootX: -2, leftFootY: 0, rightFootX: 2, rightFootY: 0, shadowRx: 13 }),
    wp({ bobY: -2, leanX: 1, leftFootX: 1, leftFootY: -3, rightFootX: -1, rightFootY: 0, shadowRx: 10 }),
  ],

  // 4-frame melee sword slash (planted stance — zero forward slide)
  attack: [
    wp({ shiftX: -1, leanX: -1, hideHipSword: true, action: 'sword_0' }),
    wp({ shiftX: 1, bobY: 1, leanX: 1, leftFootX: -1, rightFootX: 1, hideHipSword: true, action: 'sword_1' }),
    wp({ shiftX: 1, bobY: 1, leanX: 1, hideHipSword: true, action: 'sword_2' }),
    wp({ shiftX: 0, leanX: 0, hideHipSword: true, action: 'sword_3' }),
  ],

  // 4-frame overhead Highland axe tool swing
  tool: [
    wp({ shiftX: -1, bobY: -1, leanX: -1, hideHipSword: true, action: 'tool_0' }),
    wp({ shiftX: 1, bobY: 0, leanX: 1, hideHipSword: true, action: 'tool_1' }),
    wp({ shiftX: 2, bobY: 2, torsoSquash: 1, leanX: 2, leftFootX: -2, rightFootX: 2, hideHipSword: true, action: 'tool_2' }),
    wp({ shiftX: 1, bobY: 1, leanX: 1, leftFootX: -1, rightFootX: 1, hideHipSword: true, action: 'tool_3' }),
  ],

  // 4-frame crouched dodge dash
  dodge: [
    wp({ shiftX: -1, bobY: 2, torsoSquash: 1, leanX: 1, leftFootX: -2, rightFootX: 2, shadowRx: 13.5 }),
    wp({ shiftX: 3, bobY: 1, torsoSquash: 1, leanX: 3, leftFootX: -5, leftFootY: -2, rightFootX: 5, rightFootY: -2, shadowRx: 10.5, shadowAlpha: 0.24, action: 'dodge_1' }),
    wp({ shiftX: 4, bobY: 1, torsoSquash: 1, leanX: 3, leftFootX: -4, leftFootY: -1, rightFootX: 4, rightFootY: -1, shadowRx: 11.5, shadowAlpha: 0.28, action: 'dodge_2' }),
    wp({ shiftX: 1, bobY: 1, leanX: 1, leftFootX: -2, rightFootX: 2, shadowRx: 12.5 }),
  ],

  // 2-frame braced sword parry stance
  parry: [
    wp({ bobY: 1, torsoSquash: 1, leanX: -1, leftFootX: -2, rightFootX: 2, hideHipSword: true, action: 'parry_0' }),
    wp({ bobY: 1, torsoSquash: 1, leanX: -1.5, leftFootX: -2, rightFootX: 2, hideHipSword: true, action: 'parry_1' }),
  ],

  // 4-frame planted fishing rod stance
  fish: [
    wp({ bobY: 0, hideHipSword: true, action: 'fish_0' }),
    wp({ bobY: 0, torsoSquash: 1, hideHipSword: true, action: 'fish_1' }),
    wp({ bobY: 1, torsoSquash: 1, leanX: 0.5, hideHipSword: true, action: 'fish_2' }),
    wp({ bobY: 0, hideHipSword: true, action: 'fish_3' }),
  ],

  // 4-frame astride-saddle riding posture
  ride: [
    wp({ bobY: 2, torsoSquash: 1, leftFootX: -3.5, leftFootY: -4, rightFootX: 3.5, rightFootY: -4, shadowAlpha: 0.14 }),
    wp({ bobY: 1, torsoSquash: 1, leanX: 1, leftFootX: -3.5, leftFootY: -4, rightFootX: 3.5, rightFootY: -4, shadowAlpha: 0.14 }),
    wp({ bobY: 2.5, torsoSquash: 1, leanX: 0.5, leftFootX: -3.5, leftFootY: -4, rightFootX: 3.5, rightFootY: -4, shadowAlpha: 0.14 }),
    wp({ bobY: 1, torsoSquash: 1, leftFootX: -3.5, leftFootY: -4, rightFootX: 3.5, rightFootY: -4, shadowAlpha: 0.14 }),
  ],

  // 4-frame seated rowboat rowing cadence
  row: [
    wp({ bobY: 3, torsoSquash: 1, leanX: -1, leftFootX: -2, leftFootY: -6, rightFootX: 2, rightFootY: -6, shadowAlpha: 0.08, action: 'row_0' }),
    wp({ bobY: 3, torsoSquash: 1, leanX: 1.5, leftFootX: -2, leftFootY: -6, rightFootX: 2, rightFootY: -6, shadowAlpha: 0.08, action: 'row_1' }),
    wp({ bobY: 3.5, torsoSquash: 1, leanX: 0.5, leftFootX: -2, leftFootY: -6, rightFootX: 2, rightFootY: -6, shadowAlpha: 0.08, action: 'row_1' }),
    wp({ bobY: 3, torsoSquash: 1, leanX: -0.5, leftFootX: -2, leftFootY: -6, rightFootX: 2, rightFootY: -6, shadowAlpha: 0.08, action: 'row_0' }),
  ],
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

export function buildPlayerTextures(atlas: RawImageAtlas): PlayerTextureSet {
  const seData = imageToRgba(atlas.heroSE);
  const neData = imageToRgba(atlas.heroNE);

  const TOOL_KINDS: readonly PlayerToolAnimKind[] = ['axe', 'pickaxe', 'hammer', 'hoe', 'watering_can'];
  const SWORD_TIERS: readonly PlayerSwordVisualTier[] = ['rustic', 'iron', 'steel', 'silver', 'runic'];

  const buildDir = (data: Uint8ClampedArray, w: number, h: number, facing: 'SE' | 'NE', mirror: boolean) => {
    const attackByTier = Object.fromEntries(
      SWORD_TIERS.map((tier) => [
        tier,
        REAL_HERO_POSES.attack.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, { ...p, swordVisual: tier }).toTexture()),
      ]),
    ) as Record<PlayerSwordVisualTier, Texture[]>;
    const toolByKind = Object.fromEntries(
      TOOL_KINDS.map((kind) => [
        kind,
        REAL_HERO_POSES.tool.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, { ...p, toolVisual: kind }).toTexture()),
      ]),
    ) as Record<PlayerToolAnimKind, Texture[]>;

    return {
      idle: REAL_HERO_POSES.idle.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      idleBlink: warpRealHeroGrid(data, w, h, facing, mirror, REAL_HERO_POSES.idleBlink).toTexture(),
      walk: REAL_HERO_POSES.walk.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      run: REAL_HERO_POSES.run.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      attack: attackByTier.rustic,
      attackByTier,
      tool: toolByKind.axe,
      toolByKind,
      dodge: REAL_HERO_POSES.dodge.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      parry: REAL_HERO_POSES.parry.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      fish: REAL_HERO_POSES.fish.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      ride: REAL_HERO_POSES.ride.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
      row: REAL_HERO_POSES.row.map((p) => warpRealHeroGrid(data, w, h, facing, mirror, p).toTexture()),
    };
  };

  const se = buildDir(seData, atlas.heroSE.width, atlas.heroSE.height, 'SE', false);
  const sw = buildDir(seData, atlas.heroSE.width, atlas.heroSE.height, 'SE', true);
  const ne = buildDir(neData, atlas.heroNE.width, atlas.heroNE.height, 'NE', false);
  const nw = buildDir(neData, atlas.heroNE.width, atlas.heroNE.height, 'NE', true);

  const attackByTier = Object.fromEntries(
    SWORD_TIERS.map((tier) => [
      tier,
      { SE: se.attackByTier[tier], SW: sw.attackByTier[tier], NE: ne.attackByTier[tier], NW: nw.attackByTier[tier] },
    ]),
  ) as Record<PlayerSwordVisualTier, Record<FacingDir, Texture[]>>;

  const toolByKind = Object.fromEntries(
    TOOL_KINDS.map((kind) => [
      kind,
      { SE: se.toolByKind[kind], SW: sw.toolByKind[kind], NE: ne.toolByKind[kind], NW: nw.toolByKind[kind] },
    ]),
  ) as Record<PlayerToolAnimKind, Record<FacingDir, Texture[]>>;

  return {
    idle: { SE: se.idle, SW: sw.idle, NE: ne.idle, NW: nw.idle },
    idleBlink: { SE: se.idleBlink, SW: sw.idleBlink, NE: ne.idleBlink, NW: nw.idleBlink },
    walk: { SE: se.walk, SW: sw.walk, NE: ne.walk, NW: nw.walk },
    run: { SE: se.run, SW: sw.run, NE: ne.run, NW: nw.run },
    attack: { SE: se.attack, SW: sw.attack, NE: ne.attack, NW: nw.attack },
    attackByTier,
    tool: { SE: se.tool, SW: sw.tool, NE: ne.tool, NW: nw.tool },
    toolByKind,
    dodge: { SE: se.dodge, SW: sw.dodge, NE: ne.dodge, NW: nw.dodge },
    parry: { SE: se.parry, SW: sw.parry, NE: ne.parry, NW: nw.parry },
    fish: { SE: se.fish, SW: sw.fish, NE: ne.fish, NW: nw.fish },
    ride: { SE: se.ride, SW: sw.ride, NE: ne.ride, NW: nw.ride },
    row: { SE: se.row, SW: sw.row, NE: ne.row, NW: nw.row },
  };
}
