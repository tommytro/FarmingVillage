import type { Texture } from 'pixi.js';
import { PALETTE } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';

export type FacingDir = 'SE' | 'SW' | 'NE' | 'NW';

export interface PlayerCustomization {
  skinLight: string;
  skinBase: string;
  skinShadow: string;
  hairLight: string;
  hairBase: string;
  hairShadow: string;
  tunicLight: string;
  tunicDark: string;
  pantsColor: string;
  bootsColor: string;
}

export const DEFAULT_HERO_STYLE: PlayerCustomization = {
  skinLight: '#F0DEC4',
  skinBase: '#E0C6A2',
  skinShadow: '#BA9B76',
  hairLight: PALETTE.woodLight,
  hairBase: PALETTE.woodBase,
  hairShadow: PALETTE.woodMid,
  tunicLight: PALETTE.cobaltBase,
  tunicDark: PALETTE.cobaltDark,
  pantsColor: PALETTE.slateShadow,
  bootsColor: PALETTE.woodDark,
};

export interface PlayerTextureSet {
  idle: Record<FacingDir, Texture[]>;
  walk: Record<FacingDir, Texture[]>;
}

/**
 * Renders one modular 32x32 layered paper-doll frame (anchor at feet (16, 29)):
 * Layers: shadow -> backpack/cloak -> legs/boots -> torso/belt -> head/hair -> held item
 * Authored cleanly for SE (front-right) & NE (back-right), mirrored for SW & NW.
 */
function renderHeroFrame(
  facing: 'SE' | 'NE',
  stride: -1 | 0 | 1,
  bobY: number,
  style: PlayerCustomization,
): PixelBuffer {
  const buf = new PixelBuffer(32, 32);
  const cx = 16;
  const feetY = 29;
  const by = bobY;

  // 1. Ground contact shadow
  buf.ellipse(cx, feetY, 6, 2.2, PALETTE.ink, 0.36);

  // 2. Leather backpack (visible behind SE torso, prominent on NE back!)
  if (facing === 'SE') {
    buf.rect(cx - 6, feetY - 16 + by, 3, 8, PALETTE.woodMid);
    buf.rect(cx - 7, feetY - 15 + by, 1, 6, PALETTE.ink);
    buf.rect(cx - 6, feetY - 17 + by, 3, 1, PALETTE.ink);
    buf.px(cx - 5, feetY - 15 + by, PALETTE.woodLight);
  }

  // 3. Legs & Boots (6px tall, crisp stride animation)
  const leftFootY = feetY - 1 + (stride === 1 ? -1 : 0);
  const rightFootY = feetY - 1 + (stride === -1 ? -1 : 0);
  const leftFootX = cx - 3 + (stride === 1 ? 1 : stride === -1 ? -1 : 0);
  const rightFootX = cx + 1 + (stride === -1 ? -1 : stride === 1 ? 1 : 0);

  // Left leg
  buf.rect(leftFootX - 1, leftFootY - 5, 4, 6, PALETTE.ink);
  buf.rect(leftFootX, leftFootY - 5, 2, 3, style.pantsColor);
  buf.rect(leftFootX, leftFootY - 2, 2, 2, style.bootsColor);

  // Right leg
  buf.rect(rightFootX - 1, rightFootY - 5, 4, 6, PALETTE.ink);
  buf.rect(rightFootX, rightFootY - 5, 2, 3, style.pantsColor);
  buf.rect(rightFootX, rightFootY - 2, 2, 2, style.bootsColor);

  // 4. Torso & Frontier Cobalt Tunic (9px tall, 10px wide with outline)
  const torsoTop = feetY - 16 + by;
  buf.rect(cx - 5, torsoTop, 10, 10, PALETTE.ink);
  buf.rect(cx - 4, torsoTop + 1, 8, 8, style.tunicDark);
  // Lit upper-left chest
  buf.rect(cx - 4, torsoTop + 1, 5, 7, style.tunicLight);
  // Scarf / collar accent
  buf.rect(cx - 3, torsoTop + 1, 6, 2, PALETTE.dirtLight);
  buf.px(cx + 2, torsoTop + 1, PALETTE.dirtBase);
  // Leather belt & brass buckle
  buf.rect(cx - 4, torsoTop + 6, 8, 2, PALETTE.woodMid);
  buf.px(cx, torsoTop + 6, PALETTE.amberBase);

  // Arms swinging opposite stride
  const armOffset = stride;
  // Back/left arm
  buf.rect(cx - 6, torsoTop + 2 - armOffset, 2, 6, PALETTE.ink);
  buf.rect(cx - 5, torsoTop + 2 - armOffset, 1, 4, style.tunicLight);
  buf.px(cx - 5, torsoTop + 6 - armOffset, style.skinBase);
  // Front/right arm
  buf.rect(cx + 4, torsoTop + 2 + armOffset, 3, 6, PALETTE.ink);
  buf.rect(cx + 4, torsoTop + 2 + armOffset, 2, 4, style.tunicDark);
  buf.rect(cx + 4, torsoTop + 6 + armOffset, 2, 1, style.skinBase);

  // Backpack drawn OVER back when facing NE
  if (facing === 'NE') {
    buf.rect(cx - 4, torsoTop + 1, 8, 8, PALETTE.ink);
    buf.rect(cx - 3, torsoTop + 2, 6, 6, PALETTE.woodMid);
    buf.rect(cx - 3, torsoTop + 2, 4, 2, PALETTE.woodLight);
    buf.rect(cx - 2, torsoTop + 4, 4, 1, PALETTE.woodDark);
    buf.px(cx, torsoTop + 4, PALETTE.amberBase);
  }

  // 5. Chunky ~10x10 Head + Hair (2.5-head chibi-grounded proportion from E-Expanded!)
  const headTop = feetY - 26 + by;
  // Rounded head silhouette
  buf.rect(cx - 4, headTop, 9, 10, PALETTE.ink);
  buf.rect(cx - 5, headTop + 1, 11, 8, PALETTE.ink);

  if (facing === 'SE') {
    // Face skin
    buf.rect(cx - 4, headTop + 2, 9, 7, style.skinBase);
    buf.rect(cx - 4, headTop + 2, 5, 5, style.skinLight);
    buf.rect(cx + 3, headTop + 5, 2, 4, style.skinShadow);

    // Messy Highland chestnut hair cap + bangs
    buf.rect(cx - 4, headTop + 1, 9, 3, style.hairBase);
    buf.rect(cx - 4, headTop + 1, 5, 2, style.hairLight);
    buf.rect(cx - 4, headTop + 4, 2, 3, style.hairShadow); // sideburn
    buf.px(cx - 2, headTop + 4, style.hairBase);
    buf.px(cx + 1, headTop + 4, style.hairBase);
    buf.px(cx + 3, headTop + 4, style.hairShadow);

    // Crisp 1x2 dark dot eyes (shifted slightly toward SE facing right!)
    buf.rect(cx - 1, headTop + 5, 1, 2, PALETTE.ink);
    buf.rect(cx + 2, headTop + 5, 1, 2, PALETTE.ink);
  } else {
    // Back-right view (NE): full hair back with sunlit crown & subtle ear peek
    buf.rect(cx - 4, headTop + 1, 9, 8, style.hairBase);
    buf.rect(cx - 4, headTop + 1, 5, 4, style.hairLight);
    buf.rect(cx + 2, headTop + 4, 3, 5, style.hairShadow);
    buf.rect(cx - 4, headTop + 7, 9, 2, style.hairShadow);
    buf.px(cx + 4, headTop + 6, style.skinShadow);
  }

  // 6. Held / Hip Sword Accent (gives instant RPG adventurer silhouette!)
  if (facing === 'SE') {
    buf.line(cx + 5, torsoTop + 6 + armOffset, cx + 9, torsoTop + 8 + armOffset, PALETTE.ink);
    buf.line(cx + 6, torsoTop + 6 + armOffset, cx + 9, torsoTop + 7 + armOffset, PALETTE.plasterLight);
    buf.px(cx + 5, torsoTop + 5 + armOffset, PALETTE.amberBase);
  } else {
    buf.line(cx - 5, torsoTop + 5, cx - 9, torsoTop + 2, PALETTE.ink);
    buf.line(cx - 5, torsoTop + 4, cx - 8, torsoTop + 2, PALETTE.plasterLight);
  }

  return buf;
}

export function buildPlayerTextures(style: PlayerCustomization = DEFAULT_HERO_STYLE): PlayerTextureSet {
  const buildDirSet = (facing: 'SE' | 'NE', mirror: boolean) => {
    const make = (stride: -1 | 0 | 1, bobY: number) => {
      const buf = renderHeroFrame(facing, stride, bobY, style);
      return (mirror ? buf.mirrorX() : buf).toTexture();
    };
    return {
      idle: [make(0, 0), make(0, 1)],
      walk: [make(1, -1), make(0, 0), make(-1, -1), make(0, 0)],
    };
  };

  const se = buildDirSet('SE', false);
  const sw = buildDirSet('SE', true);
  const ne = buildDirSet('NE', false);
  const nw = buildDirSet('NE', true);

  return {
    idle: { SE: se.idle, SW: sw.idle, NE: ne.idle, NW: nw.idle },
    walk: { SE: se.walk, SW: sw.walk, NE: ne.walk, NW: nw.walk },
  };
}
