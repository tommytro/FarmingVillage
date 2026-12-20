/**
 * Clear-Sky Highland 40 — Locked Master Palette (Art Bible v1.0)
 * Never uses pure #000000 or #FFFFFF.
 * Includes 4-Season LUT remapping for grass and deciduous foliage.
 */

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';

export const PALETTE = {
  // Ink & Daylight Specular
  ink: '#1E2024',
  slateShadow: '#34363C',
  softLine: '#585856',
  ivory: '#F5F2E0',

  // Highland Meadow Grass (Summer / Core Anchor)
  grassDark: '#325432',
  grassMid: '#4E7B3C',
  grassBase: '#72A44C',
  grassLight: '#98C462',

  // Pine, Cypress & Canopy Foliage
  pineDark: '#1E322C',
  pineMid: '#2E4E38',
  leafMid: '#446E3C',
  leafLight: '#669448',

  // Earth & Tilled Soil
  soilDark: '#503B2E',
  soilMid: '#7E644C',
  dirtBase: '#B4A078',
  dirtLight: '#D8CCA4',

  // Slate, Cobble & Plaster
  stoneDark: '#4A4D50',
  stoneMid: '#6E706C',
  stoneLight: '#9E9C8E',
  plasterBase: '#CFCBB6',
  plasterLight: '#ECEAD8',

  // Rustic Brick & Terracotta Roofs
  brickDark: '#542826',
  brickMid: '#843E34',
  brickBase: '#B45E4A',
  brickLight: '#D6886E',

  // Weathered Timber & Cedar Shingles
  woodDark: '#3A2522',
  woodMid: '#5C3C32',
  woodBase: '#805744',
  woodLight: '#A87B5E',

  // Highland Water Teal
  waterDark: '#2E5664',
  waterBase: '#528C94',
  waterLight: '#92C8C8',

  // RPG Accents
  cobaltDark: '#2A4C72',
  cobaltBase: '#4678A8',
  crimsonDark: '#842C2C',
  crimsonBase: '#C24A44',
  amberDark: '#BD7E26',
  amberBase: '#EAB444',
  cropDark: '#486E34',
  cropBase: '#749C4C',

  // Winter Snow / Frost (derived cleanly from Cool Daylight Slate + Ivory)
  snowShadow: '#8FA2B2',
  snowMid: '#C8D6DE',
  snowLight: '#E8F0F2',
} as const;

/**
 * Seasonal LUT remaps for natural grass & deciduous foliage colors.
 * Evergreen pines/cypresses intentionally keep deep Highland pine tones year-round!
 */
export const SEASON_GRASS_MAP: Record<Season, Record<string, string>> = {
  spring: {
    [PALETTE.grassDark]: '#2E5838',
    [PALETTE.grassMid]: '#4A8644',
    [PALETTE.grassBase]: '#74B454',
    [PALETTE.grassLight]: '#A4D46E',
  },
  summer: {
    [PALETTE.grassDark]: PALETTE.grassDark,
    [PALETTE.grassMid]: PALETTE.grassMid,
    [PALETTE.grassBase]: PALETTE.grassBase,
    [PALETTE.grassLight]: PALETTE.grassLight,
  },
  autumn: {
    [PALETTE.grassDark]: '#564228',
    [PALETTE.grassMid]: '#7D6034',
    [PALETTE.grassBase]: '#A88240',
    [PALETTE.grassLight]: '#CCA656',
  },
  winter: {
    [PALETTE.grassDark]: '#5E727C',
    [PALETTE.grassMid]: '#8AA0AC',
    [PALETTE.grassBase]: '#C0CFD6',
    [PALETTE.grassLight]: '#E4EEF0',
  },
};

export const SEASON_DECIDUOUS_MAP: Record<Season, Record<string, string>> = {
  spring: {
    [PALETTE.pineDark]: '#1E362E',
    [PALETTE.pineMid]: '#305A3A',
    [PALETTE.leafMid]: '#4E8242',
    [PALETTE.leafLight]: '#7EB254',
  },
  summer: {
    [PALETTE.pineDark]: PALETTE.pineDark,
    [PALETTE.pineMid]: PALETTE.pineMid,
    [PALETTE.leafMid]: PALETTE.leafMid,
    [PALETTE.leafLight]: PALETTE.leafLight,
  },
  autumn: {
    [PALETTE.pineDark]: '#462624',
    [PALETTE.pineMid]: '#763A28',
    [PALETTE.leafMid]: '#AD5B30',
    [PALETTE.leafLight]: '#D88D42',
  },
  winter: {
    [PALETTE.pineDark]: '#3B4854',
    [PALETTE.pineMid]: '#647686',
    [PALETTE.leafMid]: '#A2B4C2',
    [PALETTE.leafLight]: '#DCE6EC',
  },
};

export function remapColor(hex: string, map: Record<string, string>): string {
  return map[hex] ?? hex;
}
