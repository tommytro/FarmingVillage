import { BIOME_DEFS, sampleBiomeAt } from './biomes';
import { buildCurvedRoad, compassLabelFromScreen, roundHalf } from './math';
import {
  WORLD_SIZE_PRESETS,
  type LostRecipeId,
  type WorldGenContext,
  type WorldPropKind,
} from './types';

interface ShrineTemplate {
  readonly recipeId: LostRecipeId;
  readonly suffix: string;
  readonly description: string;
}

const SHRINE_TEMPLATES: readonly ShrineTemplate[] = [
  {
    recipeId: 'frostroot_elixir',
    suffix: 'Frostroot Shrine',
    description: 'Ancient moss-draped monolith inscribing the lost Frostroot Elixir panacea.',
  },
  {
    recipeId: 'honey_glazed_feast',
    suffix: 'Harvest Hearth Shrine',
    description: 'Carved stone altar preserving the recipe for a grand Honey-Glazed Feast.',
  },
  {
    recipeId: 'waystone_crystal_charm',
    suffix: 'Wayfarer Rune Shrine',
    description: 'Weathered rune pillar revealing how to refine Highland Crystals from gold & silver ore.',
  },
  {
    recipeId: 'runic_highland_blade',
    suffix: 'Runeblade Monolith',
    description: 'Highland smithing shrine etched with the masterwork Runic Highland Blade formula.',
  },
];

/**
 * Generates Exploration POIs & Homesteading Discovery Features (`WORLD_GEN_VERSION = 8`):
 * - 4 Ancient Recipe Shrines (unlocking lost crafting/cooking/smithing recipes)
 * - 3–5 Ancient Wild Waystones (attunable fast-travel network)
 * - 2 additional rescuable unique captives (Bram & Freya alongside Elara)
 * - Outer-ring Ironfang Stronghold & World Boss (`dread_warlord`)
 * - Wild Orchard Glades (Apple & Pear fruit trees) + starter rim fruit trees
 */
export function generateExplorationFeatures(ctx: WorldGenContext): void {
  const {
    rng,
    cx,
    cy,
    width,
    seedHash,
    baseRotation,
    placeInSector,
    structureProps,
    decorProps,
    wallRects,
    gates,
    fortressOutlines,
    clearingPads,
    rectPads,
    treeExclusionCircles,
    treeExclusionBoxes,
    enemySpawns,
    lootChests,
    roads,
    pois,
    terraces,
  } = ctx;
  const preset = WORLD_SIZE_PRESETS[ctx.sizePreset];

  // 1. Ancient Recipe Shrines (prefer scenic elevated terraces first!)
  const usedTerraceIds = new Set<string>();
  SHRINE_TEMPLATES.forEach((tpl, idx) => {
    let tx: number;
    let ty: number;
    let dxScr: number;
    let dyScr: number;
    let terraceId: string | undefined;

    const freeTerrace = terraces.find((t) => !usedTerraceIds.has(t.id));
    if (freeTerrace) {
      usedTerraceIds.add(freeTerrace.id);
      tx = roundHalf((freeTerrace.minTx + freeTerrace.maxTx) * 0.5);
      ty = roundHalf((freeTerrace.minTy + freeTerrace.maxTy) * 0.5);
      dxScr = (tx - cx - (ty - cy)) * 24;
      dyScr = (tx - cx + (ty - cy)) * 12;
      terraceId = freeTerrace.id;
    } else {
      const ang = baseRotation + 0.8 + (idx / SHRINE_TEMPLATES.length) * Math.PI * 2;
      const loc = placeInSector(ang, 0.35, 0.42, 0.78, 7.5, false);
      tx = loc.tx;
      ty = loc.ty;
      dxScr = loc.dxScr;
      dyScr = loc.dyScr;
      clearingPads.push({ cx: tx, cy: ty, rx: 3.2, ry: 3.0, stoneCore: true });
      treeExclusionCircles.push({ cx: tx, cy: ty, rx: 4.5, ry: 4.5 });
    }

    const biome = sampleBiomeAt(seedHash, cx, cy, width, tx, ty);
    const dir = compassLabelFromScreen(dxScr, dyScr);
    const shrineId = `shrine-${idx + 1}`;
    const shrineName = `${dir} ${tpl.suffix}`;

    structureProps.push({
      id: shrineId,
      kind: 'ancientShrine',
      tx,
      ty,
      anchorX: 0.5,
      anchorY: 0.88,
      depthBias: 36,
    });
    ctx.shrines.push({
      id: shrineId,
      name: shrineName,
      description: tpl.description,
      tx,
      ty,
      recipeId: tpl.recipeId,
      biome,
      terraceId,
    });
    pois.push({
      id: `poi-${shrineId}`,
      name: shrineName,
      description: `${tpl.description} (${BIOME_DEFS[biome].name})`,
      category: 'shrine',
      tx,
      ty,
      discoverRadius: 9.0,
    });
  });

  // 2. Ancient Wild Waystones (Fast-Travel Network)
  const waystoneCount = preset.waystoneCount;
  for (let wi = 0; wi < waystoneCount; wi++) {
    const ang = baseRotation + 1.45 + (wi / waystoneCount) * Math.PI * 2;
    const loc = placeInSector(ang, 0.38, 0.46, 0.8, 7.0, false);
    const biome = sampleBiomeAt(seedHash, cx, cy, width, loc.tx, loc.ty);
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    const wsId = `wild-waystone-${wi + 1}`;
    const wsName = `${dir} Waystone`;

    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 2.8, ry: 2.8, stoneCore: true });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 4.0, ry: 4.0 });
    structureProps.push({
      id: wsId,
      kind: 'waystoneDormant',
      tx: loc.tx,
      ty: loc.ty,
      anchorX: 0.5,
      anchorY: 0.9,
      depthBias: 28,
    });
    ctx.wildWaystones.push({
      id: wsId,
      name: wsName,
      tx: loc.tx,
      ty: loc.ty,
      biome,
    });
    pois.push({
      id: `poi-${wsId}`,
      name: wsName,
      description: `Ancient carved obelisk in the ${BIOME_DEFS[biome].name}. Press [E] to attune for Fast Travel!`,
      category: 'waystone',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 9.5,
    });
  }

  // 3. Additional Unique Rescuable Captives (Bram & Freya)
  const extraCaptives = [
    {
      id: 'villager-bram',
      name: 'Bram',
      gender: 'male' as const,
      traitId: 'sturdy_mason',
      angle: baseRotation + Math.PI * 0.72,
      minR: 0.42,
      maxR: 0.62,
      enemies: ['bandit_swordsman', 'bandit_archer'] as const,
      campTitle: 'Mason Captive Camp',
    },
    {
      id: 'villager-freya',
      name: 'Freya',
      gender: 'female' as const,
      traitId: 'stalwart_heart',
      starterWeapon: 'rustic_sword' as const,
      angle: baseRotation + Math.PI * 1.48,
      minR: 0.5,
      maxR: 0.72,
      enemies: ['bandit_knight', 'bandit_archer'] as const,
      campTitle: 'Warden Captive Camp',
    },
  ];
  for (const cap of extraCaptives) {
    const loc = placeInSector(cap.angle, 0.34, cap.minR, cap.maxR, 9.5, false);
    const cTx = roundHalf(loc.tx - 1.2);
    const cTy = roundHalf(loc.ty + 0.2);
    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 3.8, ry: 3.5, stoneCore: false });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 5.0, ry: 5.0 });
    structureProps.push(
      { id: `${cap.id}-fire`, kind: 'campfire', tx: loc.tx + 1.0, ty: loc.ty + 0.1, anchorX: 0.5, anchorY: 0.92, depthBias: 20 },
      { id: `${cap.id}-post`, kind: 'captivePost', tx: cTx + 0.2, ty: cTy - 0.15, anchorX: 0.5, anchorY: 0.92, depthBias: 12 },
    );
    enemySpawns.push(
      { id: `${cap.id}-guard-1`, kind: cap.enemies[0], tx: loc.tx + 1.2, ty: loc.ty + 1.5 },
      { id: `${cap.id}-guard-2`, kind: cap.enemies[1], tx: loc.tx + 1.8, ty: loc.ty - 1.0 },
    );
    ctx.captiveSpawns.push({
      id: cap.id,
      name: cap.name,
      tx: cTx,
      ty: cTy,
      gender: cap.gender,
      traitId: cap.traitId,
      starterWeapon: cap.starterWeapon,
    });
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    pois.push({
      id: `poi-${cap.id}-camp`,
      name: `${dir} ${cap.campTitle}`,
      description: `Outlaw camp holding captive ${cap.name} — defeat the guards and rescue them!`,
      category: 'danger',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 9.5,
    });
  }

  // 4. Outer-Ring Ironfang Stronghold & World Boss (`dread_warlord`)
  const bossLoc = placeInSector(baseRotation + Math.PI * 1.15, 0.35, 0.68, 0.86, 15.0, true);
  const half = 6;
  const minTx = bossLoc.tx - half;
  const maxTx = bossLoc.tx + half;
  const minTy = bossLoc.ty - half;
  const maxTy = bossLoc.ty + half;
  const gateId = 'ironfang-stronghold-gate';
  const gateTx = bossLoc.tx;
  const gateTy = maxTy;

  rectPads.push({
    minTx,
    maxTx,
    minTy,
    maxTy,
    fullStoneCourtyard: true,
    gateApproachTiles: [
      { tx: gateTx - 1, ty: gateTy },
      { tx: gateTx, ty: gateTy },
      { tx: gateTx + 1, ty: gateTy },
      { tx: gateTx, ty: gateTy + 1 },
    ],
  });
  fortressOutlines.push({
    id: 'ironfang-stronghold',
    style: 'stone',
    minTx,
    maxTx,
    minTy,
    maxTy,
  });
  treeExclusionBoxes.push({
    minTx: minTx - 3.5,
    maxTx: maxTx + 3.5,
    minTy: minTy - 3.5,
    maxTy: maxTy + 4.0,
  });

  const wallStep = 3.2;
  const span = (a: number, b: number): number[] => {
    const segs = Math.max(1, Math.ceil((b - a) / wallStep));
    const out: number[] = [];
    for (let i = 0; i <= segs; i++) out.push(Math.round((a + ((b - a) * i) / segs) * 10) / 10);
    return out;
  };
  for (const x of span(minTx + 1.2, maxTx - 1.2)) {
    structureProps.push({ id: `ironfang-nw-${x}`, kind: 'stoneFortWall', tx: x, ty: minTy, anchorX: 0.5, anchorY: 0.795, depthBias: 8 });
  }
  for (const y of span(minTy + 1.2, maxTy - 1.2)) {
    structureProps.push({ id: `ironfang-sw-${y}`, kind: 'stoneFortWall', tx: minTx, ty: y, anchorX: 0.5, anchorY: 0.795, flipX: true, depthBias: 8 });
    structureProps.push({ id: `ironfang-ne-${y}`, kind: 'stoneFortWall', tx: maxTx, ty: y, anchorX: 0.5, anchorY: 0.795, flipX: true, depthBias: 8 });
  }
  for (const x of span(minTx + 1.2, gateTx - 3.2)) {
    structureProps.push({ id: `ironfang-sel-${x}`, kind: 'stoneFortWall', tx: x, ty: maxTy, anchorX: 0.5, anchorY: 0.795, depthBias: 10 });
  }
  for (const x of span(gateTx + 3.2, maxTx - 1.2)) {
    structureProps.push({ id: `ironfang-ser-${x}`, kind: 'stoneFortWall', tx: x, ty: maxTy, anchorX: 0.5, anchorY: 0.795, depthBias: 10 });
  }
  structureProps.push({
    id: gateId,
    kind: 'stoneGateClosed',
    tx: gateTx,
    ty: gateTy,
    anchorX: 0.5,
    anchorY: 0.828,
    depthBias: 18,
    occluder: true,
    occludeBox: { dx: -94, dy: -214, w: 188, h: 162 },
  });
  gates.push({
    id: gateId,
    propId: gateId,
    label: 'Ironfang Stronghold Gate',
    style: 'stone',
    tx: gateTx,
    ty: gateTy,
  });
  wallRects.push(
    { minTx: minTx - 0.5, maxTx: maxTx + 0.5, minTy: minTy - 0.5, maxTy: minTy + 0.5 },
    { minTx: minTx - 0.5, maxTx: minTx + 0.5, minTy: minTy - 0.5, maxTy: maxTy + 0.5 },
    { minTx: maxTx - 0.5, maxTx: maxTx + 0.5, minTy: minTy - 0.5, maxTy: maxTy + 0.5 },
    { minTx: minTx - 0.5, maxTx: gateTx - 1.55, minTy: maxTy - 0.5, maxTy: maxTy + 0.5 },
    { minTx: gateTx + 1.55, maxTx: maxTx + 0.5, minTy: maxTy - 0.5, maxTy: maxTy + 0.5 },
    { minTx: gateTx - 1.65, maxTx: gateTx + 1.65, minTy: maxTy - 0.5, maxTy: maxTy + 0.5, gateId },
  );
  structureProps.push({
    id: 'ironfang-fire',
    kind: 'campfire',
    tx: bossLoc.tx,
    ty: bossLoc.ty + 1.2,
    anchorX: 0.5,
    anchorY: 0.92,
    depthBias: 20,
  });
  enemySpawns.push(
    { id: 'ironfang-warlord', kind: 'dread_warlord', tx: bossLoc.tx, ty: bossLoc.ty - 1.2 },
    { id: 'ironfang-knight-1', kind: 'bandit_knight', tx: bossLoc.tx - 2.6, ty: bossLoc.ty + 1.8 },
    { id: 'ironfang-knight-2', kind: 'bandit_knight', tx: bossLoc.tx + 2.6, ty: bossLoc.ty + 1.8 },
    { id: 'ironfang-xbow-1', kind: 'bandit_crossbowman', tx: bossLoc.tx - 3.0, ty: bossLoc.ty - 1.6 },
    { id: 'ironfang-xbow-2', kind: 'bandit_crossbowman', tx: bossLoc.tx + 3.0, ty: bossLoc.ty - 1.6 },
  );
  lootChests.push({
    id: 'bandit-ironfang-reliquary',
    label: 'Ironfang Reliquary Chest',
    tx: bossLoc.tx,
    ty: minTy + 2.2,
    items: [
      ['knight_plate_armor', 1],
      ['pumpkin_seed', 4],
      ['melon_seed', 4],
      ['frostroot_seed', 4],
      ['apple_sapling', 2],
      ['pear_sapling', 2],
      ['gold_ingot', 4],
      ['highland_crystal', 3],
      ['wild_honey', 3],
    ],
  });
  roads.push(...buildCurvedRoad(rng, cx, cy, gateTx, gateTy + 1.8, 0.85, 0.14));
  const bossDir = compassLabelFromScreen(bossLoc.dxScr, bossLoc.dyScr);
  pois.push({
    id: 'poi-ironfang-stronghold',
    name: `${bossDir} Ironfang Stronghold`,
    description: 'Outer-ring stone bastion ruled by the Ironfang Warlord boss — guards rare seeds, saplings & relics!',
    category: 'danger',
    tx: bossLoc.tx,
    ty: bossLoc.ty,
    discoverRadius: 13.0,
  });

  // 5. Wild Orchard Glades (Apple & Pear fruit trees)
  let orchardIdx = 0;
  for (let oi = 0; oi < preset.orchardCount; oi++) {
    const ang = baseRotation + 2.1 + (oi / preset.orchardCount) * Math.PI * 2;
    const loc = placeInSector(ang, 0.4, 0.36, 0.68, 7.5, false);
    const biome = sampleBiomeAt(seedHash, cx, cy, width, loc.tx, loc.ty);
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 5.0, ry: 4.5, stoneCore: false });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 5.8, ry: 5.2 });
    const offsets: ReadonlyArray<readonly [number, number, WorldPropKind]> = [
      [-2.4, -1.6, 'appleTree'],
      [2.2, -1.4, 'pearTree'],
      [-1.4, 2.0, 'pearTree'],
      [2.0, 1.8, 'appleTree'],
    ];
    for (const [ox, oy, kind] of offsets) {
      decorProps.push({
        id: `orchard-tree-${orchardIdx++}`,
        kind,
        tx: roundHalf(loc.tx + ox),
        ty: roundHalf(loc.ty + oy),
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: 16,
      });
    }
    pois.push({
      id: `poi-orchard-${oi + 1}`,
      name: `${dir} Wild Orchard`,
      description: `Sunlit fruit grove in the ${BIOME_DEFS[biome].name} bearing harvestable Highland Apples & Golden Pears.`,
      category: 'resource',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 9.0,
    });
  }

  // Pair of starter fruit trees along the outer clearing rim so players see orchard mechanics early!
  decorProps.push(
    { id: `orchard-starter-apple`, kind: 'appleTree', tx: cx + 9.2, ty: cy - 6.8, anchorX: 0.5, anchorY: 0.92, depthBias: 16 },
    { id: `orchard-starter-pear`, kind: 'pearTree', tx: cx - 9.4, ty: cy - 5.4, anchorX: 0.5, anchorY: 0.92, depthBias: 16 },
  );
}
