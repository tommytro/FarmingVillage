import { Texture } from 'pixi.js';
import { RgbaGrid } from './rgbaGrid.ts';
import type { RawImageAtlas } from './spriteLoader.ts';
import type { FacingDir } from './playerSprites.ts';
import type { EnemyKind } from '../sim/enemies.ts';
import type { LivestockSpecies } from '../sim/livestock.ts';

/**
 * Pure continuous inverse-warp sprite animator (`src/art/entityAnimations.ts`).
 *
 * Operates directly on real palette-locked Clear-Sky Highland 40 PNG pixel data so:
 * - Zero code-drawn world art (Guardrail #1)
 * - Zero color drift outside Clear-Sky Highland 40 (Guardrail #2)
 * - Zero detached limb gaps or floating body parts (continuous inverse mapping!)
 *
 * Provides multi-frame animation sets for:
 *   1. Villagers (M/F × SE/SW/NE/NW): idle (4f), idleBlink, walk (6f), work (4f), attack (4f)
 *   2. Enemies (all 11 kinds, 4 anatomy archetypes × SE/SW/NE/NW): idle (4f), move (4–6f), windup (2f), attack (3f), stagger (2f)
 *   3. Livestock (all 5 species × SE/SW/NE/NW): idle (4f), graze (4f), walk (4f)
 *   4. Ambient Flames (`campfire.png` & `cave_torch.png`): 4 flickering flame-dance frames with rock-solid bases
 */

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

interface GenericWarpPose {
  bobY?: number;
  shiftX?: number;
  leanX?: number;
  squashY?: number;
  stretchX?: number;
  leftFootX?: number;
  leftFootY?: number;
  rightFootX?: number;
  rightFootY?: number;
  /** Optional head dip for livestock grazing/pecking (applied only on head half opposite rear) */
  headDipY?: number;
  /** Optional vertical tilt factor for quadruped gallops / spider pounces */
  bodyWave?: number;
  /** Blink upper eye pixels */
  blink?: boolean;
  /** Subtle white/ivory blade flash hint on attack peak */
  attackGlint?: boolean;
}

interface WarpMeta {
  archetype: 'humanoid' | 'quadruped' | 'slime' | 'spider';
  neckYRatio: number;
  hipYRatio: number;
  footYRatio: number;
  splitXRatio: number;
  padX: number;
  padTop: number;
  padBottom: number;
  facingSE: boolean;
  mirror: boolean;
}

function warpEntityFrame(
  srcData: Uint8ClampedArray,
  srcW: number,
  srcH: number,
  meta: WarpMeta,
  pose: GenericWarpPose,
): RgbaGrid {
  const outW = srcW + meta.padX * 2;
  const outH = srcH + meta.padTop + meta.padBottom;
  const grid = new RgbaGrid(outW, outH);

  const ox = meta.padX;
  const oy = meta.padTop;
  const bobY = pose.bobY ?? 0;
  const shiftX = pose.shiftX ?? 0;
  const leanX = pose.leanX ?? 0;
  const squashY = pose.squashY ?? 0;
  const stretchX = pose.stretchX ?? 0;
  const lfX = pose.leftFootX ?? 0;
  const lfY = pose.leftFootY ?? 0;
  const rfX = pose.rightFootX ?? 0;
  const rfY = pose.rightFootY ?? 0;
  const headDipY = pose.headDipY ?? 0;

  const neckY = Math.round(srcH * meta.neckYRatio);
  const hipY = Math.round(srcH * meta.hipYRatio);
  const footY = Math.round(srcH * meta.footYRatio);
  const splitX = srcW * meta.splitXRatio;
  const cx = srcW * 0.5;

  const sample = (sx: number, sy: number): [number, number, number, number] => {
    const ix = Math.round(sx);
    const iy = Math.round(sy);
    if (ix < 0 || iy < 0 || ix >= srcW || iy >= srcH) return [0, 0, 0, 0];
    const idx = (iy * srcW + ix) * 4;
    return [srcData[idx], srcData[idx + 1], srcData[idx + 2], srcData[idx + 3]];
  };

  for (let dy = 0; dy < outH; dy++) {
    for (let dx = 0; dx < outW; dx++) {
      const lx = dx - ox - shiftX;
      const ly = dy - oy;
      let sx = lx;
      let sy = ly;

      if (meta.archetype === 'humanoid') {
        const neckDstY = neckY + bobY;
        const hipDstY = hipY + bobY + squashY;
        if (ly <= neckDstY) {
          // Head stays 100% rigid — zero face distortion!
          sx = lx - leanX;
          sy = ly - bobY;
        } else if (ly <= hipDstY) {
          const t = Math.max(0, Math.min(1, (ly - neckDstY) / Math.max(1, hipDstY - neckDstY)));
          sx = lx - leanX * (1 - t);
          sy = neckY + t * (hipY - neckY);
        } else {
          const isRight = lx >= splitX + (rfX + lfX) * 0.15;
          const fx = isRight ? rfX : lfX;
          const fy = isRight ? rfY : lfY;
          const footDstY = footY + fy;
          if (ly > footDstY + 1) continue;
          const t = Math.max(0, Math.min(1, (ly - hipDstY) / Math.max(1, footDstY - hipDstY)));
          const shear = t * t * (3 - 2 * t);
          sx = lx - fx * shear;
          sy = hipY + t * (footY - hipY);
          if (isRight && sx < splitX - 0.8) continue;
          if (!isRight && sx > splitX + 0.8) continue;
        }
      } else if (meta.archetype === 'quadruped') {
        // Horizontal body anchor with smooth head-dip (for grazing/pecking) & anchored-to-belly leg stride!
        const hipDstY = hipY + bobY + squashY;
        const frontBias = meta.facingSE
          ? Math.max(0, Math.min(1, (lx - srcW * 0.45) / Math.max(1, srcW * 0.42)))
          : Math.max(0, Math.min(1, (lx - srcW * 0.5) / Math.max(1, srcW * 0.42)));
        const headShiftY = headDipY * frontBias * frontBias;

        if (ly <= hipDstY + headShiftY) {
          const topRatio = Math.max(0, Math.min(1, 1 - ly / Math.max(1, hipDstY)));
          sx = cx + (lx - cx) / Math.max(0.7, 1 + stretchX * 0.04) - leanX * topRatio;
          sy = ly - bobY - headShiftY;
        } else {
          const isFront = lx >= splitX;
          const fx = isFront ? rfX : lfX;
          const fy = isFront ? rfY : lfY;
          const footDstY = footY + fy;
          if (ly > footDstY + 1) continue;
          const t = Math.max(0, Math.min(1, (ly - (hipDstY + headShiftY)) / Math.max(1, footDstY - (hipDstY + headShiftY))));
          const shear = t * t;
          sx = lx - fx * shear;
          sy = hipY + t * (footY - hipY);
        }
      } else if (meta.archetype === 'slime') {
        // Bottom-anchored gelatinous squash & stretch!
        const baseDstY = footY;
        if (ly > baseDstY + 1) continue;
        const hNorm = Math.max(0, (baseDstY - ly) / Math.max(1, footY));
        const yScale = Math.max(0.65, 1 + (-squashY + bobY * -0.4) / Math.max(8, srcH));
        const xScale = Math.max(0.72, 1 + (stretchX + squashY * 0.65) / Math.max(8, srcW));
        sx = cx + (lx - cx) / xScale - leanX * hNorm;
        sy = baseDstY - (baseDstY - ly) / yScale;
      } else {
        // Spider: central carapace bounces subtly while outer left/right legs scurry in alternating phase!
        const distCenter = Math.abs(lx - cx) / Math.max(1, srcW * 0.5);
        const legFactor = Math.max(0, Math.min(1, (distCenter - 0.16) / 0.65));
        const side = lx >= cx ? 1 : -1;
        const altShiftY = side > 0 ? rfY : lfY;
        const altShiftX = side > 0 ? rfX : lfX;
        sx = lx - leanX * (1 - legFactor) - altShiftX * legFactor;
        sy = ly - bobY * (1 - legFactor * 0.65) - squashY * (1 - distCenter * 0.5) - altShiftY * legFactor;
      }

      const [r, g, b, a] = sample(sx, sy);
      if (a >= 128) {
        const idx = (dy * outW + dx) * 4;
        grid.data[idx] = r;
        grid.data[idx + 1] = g;
        grid.data[idx + 2] = b;
        grid.data[idx + 3] = 255;
      }
    }
  }

  // Optional subtle crisp 1px eye blink on front-facing humanoids (detects top-face dark eye band safely)
  if (pose.blink && meta.archetype === 'humanoid' && meta.facingSE) {
    // Only apply gentle single-pixel blink softening on skin-colored eye rows without altering silhouettes
    const eyeY0 = Math.round(oy + bobY + srcH * 0.25);
    const eyeY1 = Math.round(oy + bobY + srcH * 0.34);
    for (let y = eyeY0; y <= eyeY1; y++) {
      for (let x = ox + 3; x < outW - ox - 3; x++) {
        const idx = (y * outW + x) * 4;
        if (grid.data[idx + 3] < 128) continue;
        const lum = 0.299 * grid.data[idx] + 0.587 * grid.data[idx + 1] + 0.114 * grid.data[idx + 2];
        if (lum < 48) {
          // Verify surrounded horizontally by warm skin tones (prevents touching hair/hat outlines!)
          const li = (y * outW + (x - 1)) * 4;
          const ri = (y * outW + (x + 1)) * 4;
          const lSkin = grid.data[li] > 180 && grid.data[li + 1] > 125 && grid.data[li + 2] > 90;
          const rSkin = grid.data[ri] > 180 && grid.data[ri + 1] > 125 && grid.data[ri + 2] > 90;
          if (lSkin && rSkin) {
            grid.data[idx] = 196;
            grid.data[idx + 1] = 138;
            grid.data[idx + 2] = 98;
          }
        }
      }
    }
  }

  // Optional crisp ivory attack glint spark in front of attacking humanoid/enemy
  if (pose.attackGlint) {
    const gx = Math.round(outW * 0.78);
    const gy = Math.round(outH * (meta.facingSE ? 0.56 : 0.44));
    grid.rect(gx - 1, gy, 3, 1, '#F5F2E0', 0.92);
    grid.rect(gx, gy - 1, 1, 3, '#F5F2E0', 0.92);
  }

  return meta.mirror ? grid.mirrorX() : grid;
}

function buildDirectionalTextures(
  seImg: HTMLImageElement,
  neImg: HTMLImageElement,
  baseMeta: Omit<WarpMeta, 'facingSE' | 'mirror' | 'padBottom'>,
  poses: {
    idle: GenericWarpPose[];
    idleBlink?: GenericWarpPose;
    move: GenericWarpPose[];
    extraA?: GenericWarpPose[];
    extraB?: GenericWarpPose[];
    extraC?: GenericWarpPose[];
  },
  shadow?: { rx: number; ry: number; offsetY?: number; alpha?: number },
): {
  anchorY: number;
  idle: Record<FacingDir, Texture[]>;
  idleBlink: Record<FacingDir, Texture>;
  move: Record<FacingDir, Texture[]>;
  extraA: Record<FacingDir, Texture[]>;
  extraB: Record<FacingDir, Texture[]>;
  extraC: Record<FacingDir, Texture[]>;
} {
  const seData = imageToRgba(seImg);
  const neData = imageToRgba(neImg);
  const padBottom = shadow ? Math.ceil(shadow.ry) + 5 : 4;
  const outH = seImg.height + baseMeta.padTop + padBottom;
  const anchorY = (baseMeta.padTop + seImg.height - 2) / outH;

  const bakeWithShadow = (grid: RgbaGrid): Texture => {
    if (!shadow) return grid.toTexture();
    const out = new RgbaGrid(grid.width, grid.height);
    out.ellipse(
      Math.round(grid.width / 2),
      Math.round(baseMeta.padTop + seImg.height - 2 + (shadow.offsetY ?? 0)),
      shadow.rx,
      shadow.ry,
      '#1E2024',
      shadow.alpha ?? 0.34,
    );
    out.blit(grid, 0, 0);
    return out.toTexture();
  };

  const bakeDir = (data: Uint8ClampedArray, w: number, h: number, facingSE: boolean, mirror: boolean) => {
    const m: WarpMeta = { ...baseMeta, padBottom, facingSE, mirror };
    return {
      idle: poses.idle.map((p) => bakeWithShadow(warpEntityFrame(data, w, h, m, p))),
      idleBlink: bakeWithShadow(warpEntityFrame(data, w, h, m, poses.idleBlink ?? poses.idle[0])),
      move: poses.move.map((p) => bakeWithShadow(warpEntityFrame(data, w, h, m, p))),
      extraA: (poses.extraA ?? poses.idle).map((p) => bakeWithShadow(warpEntityFrame(data, w, h, m, p))),
      extraB: (poses.extraB ?? poses.idle).map((p) => bakeWithShadow(warpEntityFrame(data, w, h, m, p))),
      extraC: (poses.extraC ?? poses.idle).map((p) => bakeWithShadow(warpEntityFrame(data, w, h, m, p))),
    };
  };

  const se = bakeDir(seData, seImg.width, seImg.height, true, false);
  const sw = bakeDir(seData, seImg.width, seImg.height, true, true);
  const ne = bakeDir(neData, neImg.width, neImg.height, false, false);
  const nw = bakeDir(neData, neImg.width, neImg.height, false, true);

  return {
    anchorY,
    idle: { SE: se.idle, SW: sw.idle, NE: ne.idle, NW: nw.idle },
    idleBlink: { SE: se.idleBlink, SW: sw.idleBlink, NE: ne.idleBlink, NW: nw.idleBlink },
    move: { SE: se.move, SW: sw.move, NE: ne.move, NW: nw.move },
    extraA: { SE: se.extraA, SW: sw.extraA, NE: ne.extraA, NW: nw.extraA },
    extraB: { SE: se.extraB, SW: sw.extraB, NE: ne.extraB, NW: nw.extraB },
    extraC: { SE: se.extraC, SW: sw.extraC, NE: ne.extraC, NW: nw.extraC },
  };
}

// ---------- 1. Villager Animation Sets (M/F) ----------

export interface VillagerAnimSet {
  readonly anchorY: number;
  idle: Record<FacingDir, Texture[]>;
  idleBlink: Record<FacingDir, Texture>;
  walk: Record<FacingDir, Texture[]>;
  work: Record<FacingDir, Texture[]>;
  attack: Record<FacingDir, Texture[]>;
}

const HUMANOID_POSES = {
  idle: [
    {},
    { squashY: 1 },
    { bobY: 1, squashY: 1 },
    { bobY: 0 },
  ],
  idleBlink: { blink: true },
  move: [
    { bobY: 0, leftFootX: 2.6, leftFootY: -1, rightFootX: -2.6, rightFootY: 0 },
    { bobY: 1, squashY: 1, leftFootX: 1.2, leftFootY: 0, rightFootX: -1.2, rightFootY: 0 },
    { bobY: -1, leftFootX: 0, leftFootY: 0, rightFootX: 0.4, rightFootY: -1.5 },
    { bobY: 0, leftFootX: -2.6, leftFootY: 0, rightFootX: 2.6, rightFootY: -1 },
    { bobY: 1, squashY: 1, leftFootX: -1.2, leftFootY: 0, rightFootX: 1.2, rightFootY: 0 },
    { bobY: -1, leftFootX: 0.4, leftFootY: -1.5, rightFootX: 0, rightFootY: 0 },
  ],
  // work / windup
  extraA: [
    { leanX: -1, bobY: -1 },
    { leanX: 1, bobY: 0 },
    { leanX: 2, bobY: 1, squashY: 1 },
    { leanX: 1, bobY: 0 },
  ],
  // attack
  extraB: [
    { shiftX: -1, leanX: -1 },
    { shiftX: 2, bobY: 1, leanX: 2, leftFootX: -1.5, rightFootX: 1.5, attackGlint: true },
    { shiftX: 1, bobY: 1, leanX: 1 },
  ],
  // stagger
  extraC: [
    { shiftX: -2, leanX: -1.5, bobY: 1 },
    { shiftX: 1, leanX: 1, bobY: 1 },
  ],
};

export function buildVillagerAnimSet(seImg: HTMLImageElement, neImg: HTMLImageElement, shadowRx = 9.5): VillagerAnimSet {
  const built = buildDirectionalTextures(
    seImg,
    neImg,
    {
      archetype: 'humanoid',
      neckYRatio: 0.36,
      hipYRatio: 0.72,
      footYRatio: 0.96,
      splitXRatio: 0.5,
      padX: 6,
      padTop: 4,
    },
    HUMANOID_POSES,
    { rx: shadowRx, ry: shadowRx * 0.44, offsetY: 0, alpha: 0.34 },
  );
  return {
    anchorY: built.anchorY,
    idle: built.idle,
    idleBlink: built.idleBlink,
    walk: built.move,
    work: built.extraA,
    attack: built.extraB,
  };
}

// ---------- 2. Enemy Animation Sets (All 11 Kinds) ----------

export interface EnemyAnimSet {
  readonly anchorY: number;
  idle: Record<FacingDir, Texture[]>;
  move: Record<FacingDir, Texture[]>;
  windup: Record<FacingDir, Texture[]>;
  attack: Record<FacingDir, Texture[]>;
  stagger: Record<FacingDir, Texture[]>;
}

const QUADRUPED_POSES = {
  idle: [{}, { squashY: 1 }, { bobY: 1, squashY: 1 }, {}],
  move: [
    { bobY: -1, leftFootX: -2.5, leftFootY: -1, rightFootX: 2.5, rightFootY: -1 },
    { bobY: 1, squashY: 1, leftFootX: -1, rightFootX: 1 },
    { bobY: -1, leftFootX: 2.5, leftFootY: -1, rightFootX: -2.5, rightFootY: -1 },
    { bobY: 1, squashY: 1, leftFootX: 1, rightFootX: -1 },
  ],
  extraA: [
    { bobY: 1, squashY: 2, leanX: -1.5 },
    { bobY: 2, squashY: 2, leanX: -2 },
  ],
  extraB: [
    { shiftX: 2, bobY: -2, leanX: 2, leftFootX: -2, rightFootX: 2, attackGlint: true },
    { shiftX: 3, bobY: -1, leanX: 1.5 },
    { shiftX: 1, bobY: 1, squashY: 1 },
  ],
  extraC: [
    { shiftX: -2, leanX: -1, bobY: 1 },
    { shiftX: 1, leanX: 1, bobY: 1 },
  ],
};

const SLIME_POSES = {
  idle: [
    {},
    { squashY: 2, stretchX: 2 },
    { squashY: -1, stretchX: -1 },
    { squashY: 1, stretchX: 1 },
  ],
  move: [
    { squashY: 3, stretchX: 3 },
    { bobY: -3, squashY: -2, stretchX: -2 },
    { bobY: -4, squashY: -1, stretchX: -1 },
    { bobY: 1, squashY: 3, stretchX: 3 },
  ],
  extraA: [
    { squashY: 4, stretchX: 4, leanX: -1 },
    { squashY: 5, stretchX: 4, leanX: -1.5 },
  ],
  extraB: [
    { shiftX: 2, bobY: -3, squashY: -2, stretchX: -2, leanX: 2, attackGlint: true },
    { shiftX: 3, bobY: 1, squashY: 3, stretchX: 3 },
    { shiftX: 1, squashY: 1, stretchX: 1 },
  ],
  extraC: [
    { shiftX: -2, squashY: 2, stretchX: 2 },
    { shiftX: 2, squashY: 1, stretchX: 1 },
  ],
};

const SPIDER_POSES = {
  idle: [
    {},
    { bobY: 1, squashY: 1 },
    { bobY: 0 },
    { bobY: -0.5 },
  ],
  move: [
    { bobY: -1, leftFootY: -1.8, rightFootY: 1.2, leftFootX: -1.2, rightFootX: 1.2 },
    { bobY: 0, leftFootY: 0, rightFootY: 0 },
    { bobY: -1, leftFootY: 1.2, rightFootY: -1.8, leftFootX: 1.2, rightFootX: -1.2 },
    { bobY: 0, leftFootY: 0, rightFootY: 0 },
  ],
  extraA: [
    { bobY: -1.5, leanX: -1.5, squashY: -1 },
    { bobY: -2, leanX: -2, leftFootY: -1.5, rightFootY: -1.5 },
  ],
  extraB: [
    { shiftX: 2.5, bobY: -2, leanX: 2, attackGlint: true },
    { shiftX: 3, bobY: 0, leanX: 1.5 },
    { shiftX: 1, bobY: 1 },
  ],
  extraC: [
    { shiftX: -2, bobY: 1, leftFootY: -1, rightFootY: 1 },
    { shiftX: 2, bobY: 1, leftFootY: 1, rightFootY: -1 },
  ],
};

function makeEnemySet(
  seImg: HTMLImageElement,
  neImg: HTMLImageElement,
  archetype: WarpMeta['archetype'],
  shadowRx: number,
  padX = 6,
  padTop = 5,
): EnemyAnimSet {
  const poses =
    archetype === 'quadruped'
      ? QUADRUPED_POSES
      : archetype === 'slime'
        ? SLIME_POSES
        : archetype === 'spider'
          ? SPIDER_POSES
          : HUMANOID_POSES;
  const built = buildDirectionalTextures(
    seImg,
    neImg,
    {
      archetype,
      neckYRatio: archetype === 'humanoid' ? 0.34 : 0.25,
      hipYRatio: archetype === 'humanoid' ? 0.72 : archetype === 'quadruped' ? 0.64 : 0.5,
      footYRatio: 0.96,
      splitXRatio: 0.5,
      padX,
      padTop,
    },
    poses,
    { rx: shadowRx, ry: shadowRx * 0.44, offsetY: 0, alpha: 0.36 },
  );
  return {
    anchorY: built.anchorY,
    idle: built.idle,
    move: built.move,
    windup: built.extraA,
    attack: built.extraB,
    stagger: built.extraC,
  };
}

export function buildAllEnemyAnimSets(atlas: RawImageAtlas): Record<EnemyKind, EnemyAnimSet> {
  const bandit = makeEnemySet(atlas.enemyBanditSE, atlas.enemyBanditNE, 'humanoid', 10);
  return {
    wild_boar: makeEnemySet(atlas.enemyBoarSE, atlas.enemyBoarNE, 'quadruped', 14),
    highland_wolf: makeEnemySet(atlas.enemyWolfSE, atlas.enemyWolfNE, 'quadruped', 14),
    bandit_scout: bandit,
    bandit_swordsman: bandit,
    bandit_archer: makeEnemySet(atlas.enemyArcherSE, atlas.enemyArcherNE, 'humanoid', 10.5),
    bandit_knight: makeEnemySet(atlas.enemyBanditKnightSE, atlas.enemyBanditKnightNE, 'humanoid', 14),
    bandit_crossbowman: makeEnemySet(atlas.enemyCrossbowSE, atlas.enemyCrossbowNE, 'humanoid', 11),
    bandit_king: makeEnemySet(atlas.enemyBanditKingSE, atlas.enemyBanditKingNE, 'humanoid', 16),
    dread_warlord: makeEnemySet(atlas.enemyWarlordSE, atlas.enemyWarlordNE, 'humanoid', 18),
    cave_slime: makeEnemySet(atlas.enemySlimeSE, atlas.enemySlimeNE, 'slime', 12, 8, 6),
    cave_goblin: makeEnemySet(atlas.enemyGoblinSE, atlas.enemyGoblinNE, 'humanoid', 10),
    cave_spider: makeEnemySet(atlas.enemySpiderSE, atlas.enemySpiderNE, 'spider', 13, 8, 5),
  };
}

// ---------- 3. Livestock Animation Sets (All 5 Species) ----------

export interface LivestockAnimSet {
  readonly anchorY: number;
  idle: Record<FacingDir, Texture[]>;
  graze: Record<FacingDir, Texture[]>;
  walk: Record<FacingDir, Texture[]>;
}

const LIVESTOCK_POSES = {
  idle: [{}, { squashY: 1 }, { bobY: 0.5, squashY: 1 }, {}],
  // walk
  move: [
    { bobY: -0.8, leftFootX: -2.2, leftFootY: -1, rightFootX: 2.2, rightFootY: -1 },
    { bobY: 0.6, squashY: 1, leftFootX: -0.8, rightFootX: 0.8 },
    { bobY: -0.8, leftFootX: 2.2, leftFootY: -1, rightFootX: -2.2, rightFootY: -1 },
    { bobY: 0.6, squashY: 1, leftFootX: 0.8, rightFootX: -0.8 },
  ],
  // graze / peck
  extraA: [
    { headDipY: 1.5 },
    { headDipY: 3.5, leanX: 1 },
    { headDipY: 2.5, leanX: 0.8 },
    { headDipY: 3.8, leanX: 1.1 },
  ],
};

export function buildAllLivestockAnimSets(atlas: RawImageAtlas): Record<LivestockSpecies, LivestockAnimSet> {
  const make = (se: HTMLImageElement, ne: HTMLImageElement, rx: number, isBird = false): LivestockAnimSet => {
    const built = buildDirectionalTextures(
      se,
      ne,
      {
        archetype: 'quadruped',
        neckYRatio: 0.35,
        hipYRatio: isBird ? 0.68 : 0.62,
        footYRatio: 0.96,
        splitXRatio: 0.5,
        padX: 6,
        padTop: 4,
      },
      LIVESTOCK_POSES,
      { rx, ry: rx * 0.44, offsetY: 0, alpha: 0.32 },
    );
    return {
      anchorY: built.anchorY,
      idle: built.idle,
      graze: built.extraA,
      walk: built.move,
    };
  };
  return {
    chicken: make(atlas.animalChickenSE, atlas.animalChickenNE, 8, true),
    sheep: make(atlas.animalSheepSE, atlas.animalSheepNE, 12),
    cow: make(atlas.animalCowSE, atlas.animalCowNE, 14),
    donkey: make(atlas.animalDonkeySE, atlas.animalDonkeyNE, 13),
    horse: make(atlas.animalHorseSE, atlas.animalHorseNE, 14),
  };
}

// ---------- 4. Ambient Flame Dance Frames (`campfire.png` & `cave_torch.png`) ----------

/**
 * Generates 4 flickering pixel-warped flame-dance frames directly from a real
 * flame-bearing prop PNG (Clear-Sky Highland 40 preserved 100%, lower stones/shaft rock-solid!).
 */
export function buildAnimatedFlameFrames(img: HTMLImageElement, flameMaxY: number): Texture[] {
  const w = img.width;
  const h = img.height;
  const src = imageToRgba(img);

  const shifts = [
    { swayX: 0, liftY: 0, freq: 0.35 },
    { swayX: 1, liftY: -1, freq: 0.48 },
    { swayX: -1, liftY: 0.5, freq: 0.4 },
    { swayX: 0.6, liftY: -1.4, freq: 0.52 },
  ];

  return shifts.map((sh, frameIdx) => {
    const out = new RgbaGrid(w, h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sx = x;
        let sy = y;
        if (y <= flameMaxY) {
          const t = Math.max(0, Math.min(1, (flameMaxY - y) / Math.max(1, flameMaxY)));
          const wave = Math.sin(y * sh.freq + frameIdx * 1.6) * sh.swayX * t;
          sx = Math.round(x - wave);
          sy = Math.round(y - sh.liftY * t * t);
        }
        if (sx < 0 || sy < 0 || sx >= w || sy >= h) continue;
        const si = (sy * w + sx) * 4;
        const a = src[si + 3];
        if (a < 128) continue;
        const di = (y * w + x) * 4;
        const r = src[si];
        const g = src[si + 1];
        const b = src[si + 2];
        // Keep base pixels crisp; only gently warp warm flame pixels in upper region!
        if (y <= flameMaxY) {
          const isFlame = r > 170 && g > 70 && b < 170;
          if (!isFlame) {
            const origIdx = (y * w + x) * 4;
            if (src[origIdx + 3] >= 128) {
              out.data[di] = src[origIdx];
              out.data[di + 1] = src[origIdx + 1];
              out.data[di + 2] = src[origIdx + 2];
              out.data[di + 3] = 255;
            }
            continue;
          }
        }
        out.data[di] = r;
        out.data[di + 1] = g;
        out.data[di + 2] = b;
        out.data[di + 3] = 255;
      }
    }
    return out.toTexture();
  });
}
