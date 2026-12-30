import { compassLabelFromScreen, sampleProceduralWaterAt } from './math';
import type { WildAnimalSpecies, WorldGenContext } from './types';

interface PastureGladeDef {
  readonly id: string;
  readonly nameSuffix: string;
  readonly description: string;
  readonly angleOffset: number;
  readonly minNormR: number;
  readonly maxNormR: number;
  readonly herd: ReadonlyArray<{ readonly species: WildAnimalSpecies; readonly dx: number; readonly dy: number }>;
}

const PASTURE_GLADES: readonly PastureGladeDef[] = [
  {
    id: 'meadow_flock_glade',
    nameSuffix: 'Meadow Flock Glade',
    description: 'Sunlit highland pasture where wild Chickens and Sheep graze. Approach with Animal Feed or Wheat to tame them!',
    angleOffset: Math.PI * 0.42,
    minNormR: 0.3,
    maxNormR: 0.56,
    herd: [
      { species: 'chicken', dx: -1.4, dy: -0.6 },
      { species: 'chicken', dx: -0.4, dy: 0.9 },
      { species: 'sheep', dx: 1.5, dy: -0.4 },
      { species: 'sheep', dx: 0.9, dy: 1.4 },
    ],
  },
  {
    id: 'highland_grazing_vale',
    nameSuffix: 'Highland Grazing Vale',
    description: 'Lush open meadow grazed by hardy Highland Cows and a stray Sheep. Build a Barn to house them for Milk & Wool.',
    angleOffset: Math.PI * 1.12,
    minNormR: 0.38,
    maxNormR: 0.64,
    herd: [
      { species: 'cow', dx: -1.5, dy: 0.3 },
      { species: 'cow', dx: 1.4, dy: -0.6 },
      { species: 'sheep', dx: 0.4, dy: 1.6 },
    ],
  },
  {
    id: 'steed_burro_steppe',
    nameSuffix: 'Wild Steed Steppe',
    description: 'Wind-swept outer meadow roamed by wild Highland Horses and Pack Donkeys. Tame them for riding, hauling & trade routes!',
    angleOffset: Math.PI * 1.68,
    minNormR: 0.46,
    maxNormR: 0.72,
    herd: [
      { species: 'horse', dx: -1.8, dy: -0.4 },
      { species: 'horse', dx: 0.8, dy: 1.3 },
      { species: 'donkey', dx: 1.7, dy: -0.9 },
      { species: 'donkey', dx: -0.6, dy: 1.5 },
    ],
  },
];

function isClearOfWaterAndWalls(ctx: WorldGenContext, tx: number, ty: number): boolean {
  const w = sampleProceduralWaterAt(ctx.waterBodies, tx, ty, ctx.seedHash);
  if (w.inWater || w.inShore) return false;
  for (const r of ctx.wallRects) {
    if (tx >= r.minTx - 0.8 && tx <= r.maxTx + 0.8 && ty >= r.minTy - 0.8 && ty <= r.maxTy + 0.8) {
      return false;
    }
  }
  return true;
}

const HIGH_ABUNDANCE_GLADE: PastureGladeDef = {
  id: 'frontier_meadow_pasture',
  nameSuffix: 'Highland Frontier Meadow',
  description: 'Abundant highland glade where wild Horses, Cows, Sheep & Chickens graze together.',
  angleOffset: Math.PI * 0.78,
  minNormR: 0.42,
  maxNormR: 0.74,
  herd: [
    { species: 'horse', dx: -1.6, dy: 0.5 },
    { species: 'cow', dx: 1.5, dy: 0.8 },
    { species: 'sheep', dx: 0.2, dy: -1.5 },
    { species: 'chicken', dx: -0.9, dy: -0.7 },
  ],
};

/**
 * Generates deterministic Wild Pasture Glades per world seed (2 Low / 3 Normal / 4 High)
 * with tameable farm animals, pack donkeys, and highland horses — emitting dynamic POIs.
 */
export function generateWildLivestockGlades(ctx: WorldGenContext): void {
  const { baseRotation, placeInSector, meadowGlades, treeExclusionCircles, wildAnimalSpawns, pois } = ctx;
  const activeGlades =
    ctx.tuning.wildlifeAbundance === 'low'
      ? PASTURE_GLADES.slice(0, 2)
      : ctx.tuning.wildlifeAbundance === 'high'
        ? [...PASTURE_GLADES, HIGH_ABUNDANCE_GLADE]
        : PASTURE_GLADES;

  for (const glade of activeGlades) {
    const loc = placeInSector(
      baseRotation + glade.angleOffset,
      0.38,
      glade.minNormR,
      glade.maxNormR,
      8.5,
      false,
    );
    meadowGlades.push({ cx: loc.tx, cy: loc.ty, rx: 6.4, ry: 5.6 });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 5.8, ry: 5.0 });

    let idx = 1;
    for (const member of glade.herd) {
      let spawnTx = Math.round((loc.tx + member.dx) * 10) / 10;
      let spawnTy = Math.round((loc.ty + member.dy) * 10) / 10;
      if (!isClearOfWaterAndWalls(ctx, spawnTx, spawnTy)) {
        // Fallback toward glade center or small radial nudge
        let found = false;
        for (let r = 0.6; r <= 3.6 && !found; r += 0.6) {
          for (let a = 0; a < 8; a++) {
            const ang = (a / 8) * Math.PI * 2;
            const nx = Math.round((loc.tx + Math.cos(ang) * r) * 10) / 10;
            const ny = Math.round((loc.ty + Math.sin(ang) * r) * 10) / 10;
            if (isClearOfWaterAndWalls(ctx, nx, ny)) {
              spawnTx = nx;
              spawnTy = ny;
              found = true;
              break;
            }
          }
        }
      }
      wildAnimalSpawns.push({
        id: `wild-${glade.id}-${member.species}-${idx++}`,
        species: member.species,
        tx: spawnTx,
        ty: spawnTy,
      });
    }

    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    pois.push({
      id: `poi-${glade.id}`,
      name: `${dir} ${glade.nameSuffix}`,
      description: glade.description,
      category: 'wildlife',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 9.0,
    });
  }
}
