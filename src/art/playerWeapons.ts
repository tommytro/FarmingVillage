import { PALETTE } from '../engine/palette.ts';
import { RgbaGrid } from './rgbaGrid.ts';

export type PlayerToolAnimKind =
  | 'axe'
  | 'pickaxe'
  | 'hammer'
  | 'hoe'
  | 'watering_can'
  | 'fishing_cast';

export type PlayerSwordVisualTier =
  | 'rustic'
  | 'iron'
  | 'steel'
  | 'silver'
  | 'runic'
  | 'spiderfang'
  | 'cleaver'
  | 'briar'
  | 'battleaxe';

export interface WeaponAccentColors {
  edge: string;
  mid: string;
  trail: string;
}

export function getSwordVisualTierForItem(itemId: string): PlayerSwordVisualTier {
  switch (itemId) {
    case 'runic_blade':
      return 'runic';
    case 'spiderfang_blade':
      return 'spiderfang';
    case 'warchief_cleaver':
      return 'cleaver';
    case 'briar_longblade':
      return 'briar';
    case 'frostpeak_battleaxe':
      return 'battleaxe';
    case 'silver_sword':
      return 'silver';
    case 'steel_sword':
      return 'steel';
    case 'iron_sword':
      return 'iron';
    default:
      return 'rustic';
  }
}

export function getWeaponAccentColors(tier: PlayerSwordVisualTier): WeaponAccentColors {
  switch (tier) {
    case 'runic':
      return { edge: PALETTE.ivory, mid: PALETTE.waterLight, trail: PALETTE.amberBase };
    case 'silver':
      return { edge: PALETTE.ivory, mid: PALETTE.waterLight, trail: PALETTE.plasterBase };
    case 'steel':
      return { edge: PALETTE.ivory, mid: PALETTE.plasterLight, trail: PALETTE.waterLight };
    case 'iron':
      return { edge: PALETTE.ivory, mid: PALETTE.plasterBase, trail: PALETTE.stoneLight };
    case 'spiderfang':
      return { edge: PALETTE.ivory, mid: PALETTE.grassLight, trail: PALETTE.leafMid };
    case 'cleaver':
      return { edge: PALETTE.ivory, mid: PALETTE.brickLight, trail: PALETTE.crimsonBase };
    case 'briar':
      return { edge: PALETTE.ivory, mid: PALETTE.cropBase, trail: PALETTE.amberBase };
    case 'battleaxe':
      return { edge: PALETTE.ivory, mid: PALETTE.snowLight, trail: PALETTE.waterBase };
    default:
      return { edge: PALETTE.ivory, mid: PALETTE.plasterBase, trail: PALETTE.cobaltBase };
  }
}

interface WeaponPalette {
  bladeEdge: string;
  bladeMain: string;
  bladeShade: string;
  guard: string;
  guardShade: string;
  grip: string;
  pommel: string;
  gem?: string;
  length: number;
  width: number;
}

const WEAPON_SPECS: Record<PlayerSwordVisualTier, WeaponPalette> = {
  rustic: {
    bladeEdge: PALETTE.plasterLight,
    bladeMain: PALETTE.plasterBase,
    bladeShade: PALETTE.stoneLight,
    guard: PALETTE.amberBase,
    guardShade: PALETTE.amberDark,
    grip: PALETTE.woodMid,
    pommel: PALETTE.amberDark,
    length: 19,
    width: 1.5,
  },
  iron: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.plasterLight,
    bladeShade: PALETTE.stoneLight,
    guard: PALETTE.stoneLight,
    guardShade: PALETTE.stoneMid,
    grip: PALETTE.woodDark,
    pommel: PALETTE.stoneLight,
    length: 21,
    width: 1.6,
  },
  steel: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.snowLight,
    bladeShade: PALETTE.snowShadow,
    guard: PALETTE.amberBase,
    guardShade: PALETTE.woodMid,
    grip: PALETTE.cobaltDark,
    pommel: PALETTE.amberBase,
    length: 23,
    width: 1.8,
  },
  silver: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.snowLight,
    bladeShade: PALETTE.waterLight,
    guard: PALETTE.waterLight,
    guardShade: PALETTE.waterBase,
    grip: PALETTE.cobaltDark,
    pommel: PALETTE.ivory,
    gem: PALETTE.waterLight,
    length: 24,
    width: 1.8,
  },
  runic: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.waterLight,
    bladeShade: PALETTE.waterBase,
    guard: PALETTE.amberBase,
    guardShade: PALETTE.amberDark,
    grip: PALETTE.cobaltDark,
    pommel: PALETTE.amberBase,
    gem: PALETTE.amberBase,
    length: 25,
    width: 2.0,
  },
  spiderfang: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.grassLight,
    bladeShade: PALETTE.leafMid,
    guard: PALETTE.stoneDark,
    guardShade: PALETTE.ink,
    grip: PALETTE.woodDark,
    pommel: PALETTE.grassLight,
    gem: PALETTE.crimsonBase,
    length: 22,
    width: 1.6,
  },
  cleaver: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.stoneLight,
    bladeShade: PALETTE.stoneDark,
    guard: PALETTE.brickMid,
    guardShade: PALETTE.brickDark,
    grip: PALETTE.woodDark,
    pommel: PALETTE.brickBase,
    length: 23,
    width: 3.1,
  },
  briar: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.plasterLight,
    bladeShade: PALETTE.cropBase,
    guard: PALETTE.amberBase,
    guardShade: PALETTE.cropDark,
    grip: PALETTE.woodMid,
    pommel: PALETTE.amberBase,
    gem: PALETTE.cropBase,
    length: 25,
    width: 1.7,
  },
  battleaxe: {
    bladeEdge: PALETTE.ivory,
    bladeMain: PALETTE.snowMid,
    bladeShade: PALETTE.waterDark,
    guard: PALETTE.woodLight,
    guardShade: PALETTE.woodMid,
    grip: PALETTE.woodMid,
    pommel: PALETTE.stoneLight,
    gem: PALETTE.waterLight,
    length: 25,
    width: 1.6,
  },
};

function drawLocalPolyStamp(
  tmp: RgbaGrid,
  cx: number,
  cy: number,
  vx: number,
  vy: number,
  px: number,
  py: number,
  d: number,
  perp: number,
  color: string,
): void {
  tmp.px(cx + vx * d + px * perp, cy + vy * d + py * perp, color);
}

/**
 * Draws a crisp 1x pixel-art sword or heavy weapon rotated along `angleRad` from `(handX, handY)`
 * with a clean 1px `#1E2024` outer contour applied on a local scratch layer so blades stay sharp.
 */
export function drawOrientedWeapon(
  dst: RgbaGrid,
  handX: number,
  handY: number,
  angleRad: number,
  tier: PlayerSwordVisualTier,
  bright = false,
): void {
  const spec = WEAPON_SPECS[tier];
  const pad = 34;
  const tmp = new RgbaGrid(pad * 2 + 1, pad * 2 + 1);
  const cx = pad;
  const cy = pad;
  const vx = Math.cos(angleRad);
  const vy = Math.sin(angleRad);
  const px = -vy; // perpendicular left
  const py = vx;

  // Pommel & wrapped hilt behind hand
  drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, -4, 0, spec.pommel);
  for (let d = -3; d <= 1; d += 0.5) {
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, 0, spec.grip);
  }

  if (tier === 'battleaxe') {
    // Long timber haft with twin-bearded frostpeak war-axe head
    for (let d = 1; d <= spec.length; d += 0.5) {
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, -0.3, PALETTE.woodLight);
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, 0.4, PALETTE.woodMid);
    }
    const headBase = spec.length - 7;
    for (let d = headBase; d <= spec.length + 1; d += 0.5) {
      const t = (d - headBase) / 8;
      const spread = 1.6 + Math.sin(t * Math.PI) * 5.2;
      for (let w = -spread; w <= spread; w += 0.5) {
        if (Math.abs(w) < 1.1) continue;
        const absW = Math.abs(w);
        const col =
          absW > spread - 1.15
            ? bright
              ? PALETTE.ivory
              : spec.bladeEdge
            : w < 0
              ? spec.bladeMain
              : spec.bladeShade;
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w, col);
      }
    }
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, spec.length - 3, 0, PALETTE.waterLight);
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, spec.length + 2, 0, spec.bladeEdge);
  } else {
    // Crossguard
    const guardHalf = tier === 'cleaver' ? 3.5 : tier === 'briar' || tier === 'runic' ? 4.4 : 3.4;
    for (let w = -guardHalf; w <= guardHalf; w += 0.5) {
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, 2.2, w, w <= 0 ? spec.guard : spec.guardShade);
    }
    if (tier === 'briar') {
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, 3.0, -guardHalf, PALETTE.amberBase);
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, 3.0, guardHalf, PALETTE.amberBase);
    }

    // Blade body
    for (let d = 3.2; d <= spec.length; d += 0.45) {
      const t = (d - 3.2) / Math.max(1, spec.length - 3.2);
      const curveOff =
        tier === 'spiderfang' ? Math.sin(t * Math.PI) * 2.2 : tier === 'cleaver' ? (t > 0.35 ? 0.6 : 0) : 0;
      let halfW = spec.width;
      if (tier === 'cleaver') {
        halfW = d < 9 ? 1.7 : d > spec.length - 2.6 ? 1.3 : 3.0;
      } else if (t > 0.72) {
        halfW = spec.width * Math.max(0.15, (1 - t) / 0.28);
      }

      for (let w = -halfW; w <= halfW; w += 0.45) {
        let col = spec.bladeMain;
        if (w <= -halfW + 0.8) {
          col = bright ? PALETTE.ivory : spec.bladeEdge;
        } else if (w >= halfW - 0.8) {
          col = spec.bladeShade;
        }
        if (tier === 'runic' && Math.abs(w) <= 0.45 && t > 0.14 && t < 0.78 && Math.round(d) % 3 === 0) {
          col = PALETTE.amberBase;
        } else if (tier === 'spiderfang' && w > 0.2 && t > 0.2 && t < 0.7 && Math.round(d) % 4 === 0) {
          col = PALETTE.crimsonDark;
        } else if (tier === 'cleaver' && w < -halfW + 1.0 && Math.round(d) % 5 === 0) {
          continue; // Subtle jagged notch on the heavy cleaver edge
        }
        if (bright && Math.abs(w) < 0.6 && t > 0.1 && t < 0.9) {
          col = PALETTE.ivory;
        }
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w + curveOff, col);
      }
    }

    if (spec.gem) {
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, 2.2, 0, spec.gem);
    }
    // Bright crisp tip pixel
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, spec.length + 0.6, tier === 'spiderfang' ? 0.5 : 0, PALETTE.ivory);
  }

  tmp.addOutline(PALETTE.ink);
  dst.blit(tmp, Math.round(handX) - cx, Math.round(handY) - cy);
}

/**
 * Draws a crisp 1x pixel-art tool rotated along `angleRad` from `(handX, handY)`.
 * Includes distinct silhouettes for axe, pickaxe, hammer, hoe, watering can, fishing rod, and rowboat oar.
 */
export function drawOrientedTool(
  dst: RgbaGrid,
  handX: number,
  handY: number,
  angleRad: number,
  kind: PlayerToolAnimKind | 'fish' | 'row',
  frameIdx: number,
): void {
  const pad = 34;
  const tmp = new RgbaGrid(pad * 2 + 1, pad * 2 + 1);
  const cx = pad;
  const cy = pad;
  const vx = Math.cos(angleRad);
  const vy = Math.sin(angleRad);
  const px = -vy;
  const py = vx;

  if (kind === 'watering_can') {
    const tilt = Math.sin(angleRad * 0.6) * 0.1;
    const tx = Math.cos(angleRad * 0.4 + tilt);
    const ty = Math.sin(angleRad * 0.4 + tilt);
    const nx = -ty;
    const ny = tx;
    // Rounded tin body
    for (let d = 0; d <= 8; d += 0.5) {
      for (let w = -3.2; w <= 3.2; w += 0.5) {
        const col =
          w < -1.5
            ? PALETTE.plasterBase
            : w < 1.0
              ? PALETTE.stoneLight
              : PALETTE.stoneMid;
        drawLocalPolyStamp(tmp, cx, cy, tx, ty, nx, ny, d, w, col);
      }
    }
    // Curved spout extending toward target
    for (let d = 8; d <= 14; d += 0.5) {
      const sOff = -(d - 8) * 0.35;
      drawLocalPolyStamp(tmp, cx, cy, tx, ty, nx, ny, d, sOff - 0.5, PALETTE.stoneLight);
      drawLocalPolyStamp(tmp, cx, cy, tx, ty, nx, ny, d, sOff + 0.5, PALETTE.stoneMid);
    }
    // Brass spout rose
    drawLocalPolyStamp(tmp, cx, cy, tx, ty, nx, ny, 14.5, -2.5, PALETTE.amberBase);
    drawLocalPolyStamp(tmp, cx, cy, tx, ty, nx, ny, 14.5, -1.5, PALETTE.amberDark);
    tmp.addOutline(PALETTE.ink);
    dst.blit(tmp, Math.round(handX) - cx, Math.round(handY) - cy);

    // Animated pouring water droplets outside the outline pass so water sparkles cleanly!
    if (frameIdx >= 1 && frameIdx <= 4) {
      const sx = handX + tx * 15 - nx * 2;
      const sy = handY + ty * 15 - ny * 2;
      const dropCount = frameIdx === 2 || frameIdx === 3 ? 6 : 3;
      for (let i = 0; i < dropCount; i++) {
        const f = ((i + frameIdx * 0.45) % dropCount) / dropCount;
        const dx = sx + tx * (2 + f * 7) + (i % 2 === 0 ? -1 : 1) * f * 2;
        const dy = sy + 2 + f * 12;
        dst.px(dx, dy, i % 3 === 0 ? PALETTE.ivory : i % 2 === 0 ? PALETTE.waterLight : PALETTE.waterBase, 0.92);
      }
    }
    return;
  }

  if (kind === 'fishing_cast' || kind === 'fish') {
    const rodLen = 25;
    const flex = kind === 'fish' ? (frameIdx % 4 === 2 ? 0.32 : frameIdx % 4 === 1 ? -0.1 : 0.14) : frameIdx === 1 ? -0.35 : frameIdx === 2 ? 0.42 : 0.1;
    for (let i = 0; i <= rodLen; i++) {
      const t = i / rodLen;
      const bend = flex * t * t * 14;
      const rx = cx + vx * i + px * bend;
      const ry = cy + vy * i + py * bend;
      tmp.px(rx, ry, t > 0.72 ? PALETTE.dirtLight : t > 0.25 ? PALETTE.woodLight : PALETTE.woodMid);
      if (i < 5) tmp.px(rx + px, ry + py, PALETTE.woodDark);
    }
    // Cork reel & golden tip ring
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, 3, 1.4, PALETTE.stoneLight);
    const tipBend = flex * 14;
    tmp.px(cx + vx * rodLen + px * tipBend, cy + vy * rodLen + py * tipBend, PALETTE.amberBase);
    tmp.addOutline(PALETTE.ink);
    dst.blit(tmp, Math.round(handX) - cx, Math.round(handY) - cy);
    return;
  }

  if (kind === 'row') {
    const shaftLen = 20;
    for (let d = -2; d <= shaftLen; d += 0.5) {
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, 0, d < 6 ? PALETTE.woodMid : PALETTE.woodLight);
      if (d > shaftLen - 7) {
        const w = d > shaftLen - 2 ? 1.5 : 2.1;
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, -w * 0.5, PALETTE.woodLight);
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w * 0.5, PALETTE.woodMid);
      }
    }
    tmp.addOutline(PALETTE.ink);
    dst.blit(tmp, Math.round(handX) - cx, Math.round(handY) - cy);
    return;
  }

  // Standard long-shaft tools: axe, pickaxe, hammer, hoe
  const shaftLen = kind === 'hammer' ? 15 : kind === 'hoe' ? 22 : 20;
  for (let d = -3; d <= shaftLen; d += 0.5) {
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, -0.25, PALETTE.woodLight);
    drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, 0.55, PALETTE.woodMid);
  }

  if (kind === 'axe') {
    for (let d = shaftLen - 4.5; d <= shaftLen + 0.5; d += 0.5) {
      const t = (d - (shaftLen - 4.5)) / 5;
      const bladeReach = 2.6 + Math.sin(t * Math.PI) * 3.8;
      for (let w = -1.2; w <= bladeReach; w += 0.5) {
        const col =
          w > bladeReach - 1.0
            ? PALETTE.ivory
            : w > bladeReach - 2.1
              ? PALETTE.plasterLight
              : PALETTE.stoneMid;
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w, col);
      }
    }
  } else if (kind === 'pickaxe') {
    // Double-tine curved Highland mining pick
    for (let w = -6.2; w <= 6.2; w += 0.45) {
      const arc = Math.abs(w) * Math.abs(w) * 0.08;
      const d = shaftLen - 1.2 - arc;
      const col =
        Math.abs(w) > 4.6
          ? PALETTE.ivory
          : Math.abs(w) > 2.2
            ? PALETTE.plasterBase
            : PALETTE.stoneMid;
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w, col);
      if (Math.abs(w) < 3.6) {
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d + 0.9, w, PALETTE.stoneDark);
      }
    }
  } else if (kind === 'hammer') {
    // Heavy iron-banded carpenter mallet
    for (let d = shaftLen - 3; d <= shaftLen + 1.5; d += 0.5) {
      for (let w = -4.2; w <= 4.2; w += 0.5) {
        const isBand = Math.abs(w) >= 3.0;
        const col = isBand
          ? w < 0
            ? PALETTE.plasterLight
            : PALETTE.stoneMid
          : d < shaftLen - 1
            ? PALETTE.woodLight
            : PALETTE.woodMid;
        drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w, col);
      }
    }
  } else if (kind === 'hoe') {
    // Angled flat garden hoe blade
    for (let w = 0.2; w <= 6.2; w += 0.45) {
      const d = shaftLen - 0.5 - w * 0.25;
      const col = w > 4.8 ? PALETTE.ivory : w > 2.5 ? PALETTE.plasterBase : PALETTE.stoneMid;
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d, w, col);
      drawLocalPolyStamp(tmp, cx, cy, vx, vy, px, py, d + 0.9, w, PALETTE.stoneDark);
    }
  }

  tmp.addOutline(PALETTE.ink);
  dst.blit(tmp, Math.round(handX) - cx, Math.round(handY) - cy);
}

/**
 * Draws a tapered pixel-art crescent smear ribbon along an elliptical arc.
 * Tapers cleanly from a razor-thin trailing tail into a bold, glowing leading edge.
 */
export function drawTaperedSlashSmear(
  dst: RgbaGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  tier: PlayerSwordVisualTier,
  intensity = 1,
): void {
  const accent = getWeaponAccentColors(tier);
  const steps = Math.max(24, Math.ceil(Math.abs(endDeg - startDeg) * 0.9));

  for (let i = 0; i <= steps; i++) {
    const t = i / steps; // 0 = trailing tail, 1 = leading blade edge
    const deg = startDeg + (endDeg - startDeg) * t;
    const rad = (deg * Math.PI) / 180;
    const thickness = Math.pow(t, 0.72) * 5.4 * (t > 0.88 ? 1 - (t - 0.88) / 0.16 : 1);

    const cos = Math.cos(rad);
    const sin = Math.sin(rad);

    for (let rOff = -thickness; rOff <= 1.2; rOff += 0.75) {
      const distNorm = Math.abs(rOff) / Math.max(1, thickness);
      const x = cx + cos * (rx + rOff);
      const y = cy + sin * (ry + rOff * 0.68);
      let col = accent.mid;
      let alpha = 0.76 * intensity;

      if (rOff >= -0.8 && t > 0.25) {
        col = accent.edge;
        alpha = (0.55 + t * 0.43) * intensity;
      } else if (distNorm < 0.52) {
        col = accent.mid;
        alpha = (0.28 + t * 0.56) * intensity;
      } else {
        col = accent.trail;
        alpha = (0.14 + t * 0.34) * intensity;
      }
      if (alpha > 0.08) {
        dst.px(x, y, col, Math.min(0.96, alpha));
      }
    }
  }
}

/**
 * Draws a crisp tapered motion arc for overhead tool chops & strikes.
 */
export function drawToolMotionSmear(
  dst: RgbaGrid,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  startDeg: number,
  endDeg: number,
  color: string = PALETTE.plasterLight,
  intensity = 0.75,
): void {
  const steps = Math.max(18, Math.ceil(Math.abs(endDeg - startDeg) * 0.7));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const rad = ((startDeg + (endDeg - startDeg) * t) * Math.PI) / 180;
    const thickness = Math.sin(t * Math.PI) * 2.6;
    for (let rOff = -thickness; rOff <= 0.6; rOff += 0.8) {
      const x = cx + Math.cos(rad) * (rx + rOff);
      const y = cy + Math.sin(rad) * (ry + rOff * 0.72);
      const a = (0.2 + t * 0.6) * intensity * (rOff >= -0.3 ? 1 : 0.6);
      dst.px(x, y, rOff >= -0.3 ? PALETTE.ivory : color, Math.min(0.88, a));
    }
  }
}
