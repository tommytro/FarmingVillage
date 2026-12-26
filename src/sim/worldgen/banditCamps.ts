import type { ItemId } from '../items';
import { buildCurvedRoad, compassLabelFromScreen, roundHalf } from './math';
import type { PlacedSectorPoint, WorldGenContext, WorldPropKind } from './types';

export type RaiderCampShape =
  | 'open_outpost'
  | 'l_stockade'
  | 'horseshoe_stockade'
  | 'toll_roadblock'
  | 'east_bastion';

export interface RaiderLootTheme {
  readonly key: string;
  readonly nameSuffix: string;
  readonly description: string;
  readonly items: ReadonlyArray<readonly [ItemId, number]>;
}

export const RAIDER_LOOT_THEMES: readonly RaiderLootTheme[] = [
  {
    key: 'stockade',
    nameSuffix: 'Raider Stockade',
    description: 'Fortified timber-raider camp hidden in the pines with a stocked supply chest.',
    items: [
      ['timber_log', 28],
      ['rough_stone', 12],
      ['wild_hide', 8],
      ['turnip_seed', 6],
      ['root_stew', 3],
    ],
  },
  {
    key: 'toll',
    nameSuffix: 'Toll Camp',
    description: 'Palisade roadblock camp along the frontier trail guarding stolen ore and provisions.',
    items: [
      ['iron_ore', 16],
      ['rough_stone', 10],
      ['iron_ingot', 4],
      ['carrot_seed', 6],
      ['berry_tart', 4],
    ],
  },
  {
    key: 'quarry',
    nameSuffix: 'Quarry Camp',
    description: 'Raider mining encampment holding iron ingots and a Reinforced Pickaxe.',
    items: [
      ['steel_pickaxe', 1],
      ['iron_ore', 20],
      ['iron_ingot', 8],
      ['rough_stone', 18],
      ['roasted_meat', 4],
    ],
  },
  {
    key: 'hunters',
    nameSuffix: 'Poacher Encampment',
    description: 'Outlaw hunting camp stocked with cured hides, roasted game, and salvaged iron.',
    items: [
      ['wild_hide', 14],
      ['roasted_meat', 6],
      ['iron_ingot', 5],
      ['wheat_seed', 8],
      ['timber_log', 16],
    ],
  },
  {
    key: 'forge',
    nameSuffix: 'Smuggler Outpost',
    description: 'Bandit supply post packed with smelted bars, lumber, and trail rations.',
    items: [
      ['iron_ingot', 10],
      ['iron_ore', 14],
      ['rough_stone', 16],
      ['root_stew', 4],
      ['berry_tart', 4],
    ],
  },
];

export interface BanditCampsResult {
  readonly captiveTx: number;
  readonly captiveTy: number;
  readonly ironRidge: PlacedSectorPoint;
  readonly timberGlade: PlacedSectorPoint;
}

/**
 * Generates Section 3 of the Highland Valley blueprint:
 * Captive Scout Outpost (Elara), Primary Timber/Stone Fortress (Bandit King),
 * optional 2nd Fortress, pre-placed Iron Ridge & Timber Glade hubs, and 2–4 Raider Camps.
 */
export function generateBanditCampsAndFortresses(
  ctx: WorldGenContext,
  primaryIsStoneFort: boolean,
  hasSecondaryFort: boolean,
  secondaryIsStone: boolean,
  raiderCampCount: number,
): BanditCampsResult {
  const {
    cx,
    cy,
    rng,
    baseRotation,
    placeInSector,
    structureProps,
    wallRects,
    gates,
    fortressOutlines,
    roads,
    clearingPads,
    rectPads,
    treeExclusionCircles,
    treeExclusionBoxes,
    enemySpawns,
    lootChests,
    pois,
  } = ctx;

  const stampFortress = (
    fortId: string,
    isPrimary: boolean,
    isStone: boolean,
    sectorAngle: number,
  ): { tx: number; ty: number; gateTx: number; gateTy: number } => {
    const halfSpan = isStone ? 9 : 6;
    const loc = placeInSector(sectorAngle, 0.34, 0.68, 0.87, halfSpan + 6.5, true);
    const minTx = loc.tx - halfSpan;
    const maxTx = loc.tx + halfSpan;
    const minTy = loc.ty - halfSpan;
    const maxTy = loc.ty + halfSpan;
    const gateTx = loc.tx;
    const gateTy = maxTy;
    const gateId = isPrimary ? 'bandit-fortress-gate' : `${fortId}-gate`;
    const wallKind: WorldPropKind = isStone ? 'stoneFortWall' : 'palisadeWall';
    const gateKind: WorldPropKind = isStone ? 'stoneGateClosed' : 'banditGateClosed';
    const wallAnchorY = isStone ? 0.795 : 0.804;
    const gateAnchorY = isStone ? 0.828 : 0.809;
    const wallStep = isStone ? 3.4 : 2.6;

    rectPads.push({
      minTx,
      maxTx,
      minTy,
      maxTy,
      fullStoneCourtyard: isStone,
      stoneMinTx: minTx + 3,
      stoneMaxTx: maxTx - 3,
      stoneMinTy: minTy + 2,
      stoneMaxTy: maxTy - 3,
      gateApproachTiles: [
        { tx: gateTx - 1, ty: gateTy },
        { tx: gateTx, ty: gateTy },
        { tx: gateTx + 1, ty: gateTy },
        { tx: gateTx, ty: gateTy + 1 },
        { tx: gateTx, ty: gateTy + 2 },
      ],
    });
    fortressOutlines.push({
      id: fortId,
      style: isStone ? 'stone' : 'timber',
      minTx,
      maxTx,
      minTy,
      maxTy,
    });
    treeExclusionBoxes.push({
      minTx: minTx - 4.0,
      maxTx: maxTx + 4.0,
      minTy: minTy - 4.0,
      maxTy: maxTy + 4.5,
    });

    const sampleSpan = (start: number, end: number, maxStep: number): number[] => {
      if (end < start) return [];
      const segments = Math.max(1, Math.ceil((end - start) / maxStep));
      const pts: number[] = [];
      for (let i = 0; i <= segments; i++) {
        pts.push(Math.round((start + ((end - start) * i) / segments) * 10) / 10);
      }
      return pts;
    };
    const cornerMargin = isStone ? 1.4 : 1.0;

    for (const x of sampleSpan(minTx + cornerMargin, maxTx - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-nw-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: minTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 8,
      });
    }
    for (const y of sampleSpan(minTy + cornerMargin, maxTy - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-sw-${Math.round(y * 10)}`,
        kind: wallKind,
        tx: minTx,
        ty: y,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        flipX: true,
        depthBias: 8,
      });
    }
    for (const y of sampleSpan(minTy + cornerMargin, maxTy - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-ne-${Math.round(y * 10)}`,
        kind: wallKind,
        tx: maxTx,
        ty: y,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        flipX: true,
        depthBias: 8,
      });
    }
    const gateClear = isStone ? 3.5 : 2.5;
    for (const x of sampleSpan(minTx + cornerMargin, gateTx - gateClear, wallStep)) {
      structureProps.push({
        id: `${fortId}-sel-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: maxTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 10,
      });
    }
    for (const x of sampleSpan(gateTx + gateClear, maxTx - cornerMargin, wallStep)) {
      structureProps.push({
        id: `${fortId}-ser-${Math.round(x * 10)}`,
        kind: wallKind,
        tx: x,
        ty: maxTy,
        anchorX: 0.5,
        anchorY: wallAnchorY,
        depthBias: 10,
      });
    }

    const gateLabel = isStone ? 'Stone Fortress Gate' : 'Bandit Fortress Gate';
    structureProps.push({
      id: gateId,
      kind: gateKind,
      tx: gateTx,
      ty: gateTy,
      anchorX: 0.5,
      anchorY: gateAnchorY,
      depthBias: 18,
      occluder: true,
      occludeBox: isStone
        ? { dx: -94, dy: -214, w: 188, h: 162 }
        : { dx: -76, dy: -136, w: 152, h: 100 },
    });
    gates.push({
      id: gateId,
      propId: gateId,
      label: gateLabel,
      style: isStone ? 'stone' : 'timber',
      tx: gateTx,
      ty: gateTy,
    });

    const wallHalfThick = isStone ? 0.5 : 0.36;
    const gateHalfOpen = isStone ? 1.65 : 1.4;
    wallRects.push(
      { minTx: minTx - 0.55, maxTx: maxTx + 0.55, minTy: minTy - wallHalfThick, maxTy: minTy + wallHalfThick },
      { minTx: minTx - wallHalfThick, maxTx: minTx + wallHalfThick, minTy: minTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: maxTx - wallHalfThick, maxTx: maxTx + wallHalfThick, minTy: minTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: minTx - 0.55, maxTx: gateTx - gateHalfOpen + 0.1, minTy: maxTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      { minTx: gateTx + gateHalfOpen - 0.1, maxTx: maxTx + 0.55, minTy: maxTy - wallHalfThick, maxTy: maxTy + wallHalfThick },
      {
        minTx: gateTx - gateHalfOpen,
        maxTx: gateTx + gateHalfOpen,
        minTy: maxTy - wallHalfThick,
        maxTy: maxTy + wallHalfThick,
        gateId,
      },
    );

    structureProps.push(
      {
        id: `${fortId}-campfire`,
        kind: 'campfire',
        tx: loc.tx,
        ty: loc.ty + 0.8,
        anchorX: 0.5,
        anchorY: 0.92,
        depthBias: 20,
      },
      {
        id: `${fortId}-supplies-w`,
        kind: 'campSupplies',
        tx: minTx + 2.4,
        ty: minTy + 2.4,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${fortId}-supplies-e`,
        kind: 'campSupplies',
        tx: maxTx - 2.2,
        ty: minTy + 2.6,
        anchorX: 0.5,
        anchorY: 0.92,
      },
      {
        id: `${fortId}-bench-e`,
        kind: 'campBench',
        tx: maxTx - 2.6,
        ty: minTy + 5.2,
        anchorX: 0.5,
        anchorY: 0.92,
      },
    );
    if (isStone) {
      structureProps.push({
        id: `${fortId}-bench-w`,
        kind: 'campBench',
        tx: minTx + 2.6,
        ty: minTy + 5.2,
        anchorX: 0.5,
        anchorY: 0.92,
      });
    }

    if (isStone) {
      enemySpawns.push(
        { id: `${fortId}-knight-1`, kind: 'bandit_knight', tx: loc.tx - 2.8, ty: loc.ty + 3.2 },
        { id: `${fortId}-knight-2`, kind: 'bandit_knight', tx: loc.tx + 2.8, ty: loc.ty + 3.2 },
        { id: `${fortId}-sword-1`, kind: 'bandit_swordsman', tx: loc.tx, ty: loc.ty + 2.4 },
        { id: `${fortId}-xbow-1`, kind: 'bandit_crossbowman', tx: loc.tx - 3.8, ty: loc.ty - 1.4 },
        { id: `${fortId}-xbow-2`, kind: 'bandit_crossbowman', tx: loc.tx + 3.8, ty: loc.ty - 1.4 },
        { id: `${fortId}-archer-1`, kind: 'bandit_archer', tx: loc.tx - 1.6, ty: loc.ty - 3.0 },
      );
      if (isPrimary) {
        enemySpawns.push(
          { id: `${fortId}-knight-3`, kind: 'bandit_knight', tx: loc.tx + 1.8, ty: loc.ty - 2.6 },
          { id: 'bandit-king', kind: 'bandit_king', tx: loc.tx, ty: loc.ty - 1.2 },
        );
      } else {
        enemySpawns.push({ id: `${fortId}-knight-boss`, kind: 'bandit_knight', tx: loc.tx, ty: loc.ty - 1.2 });
      }
    } else {
      enemySpawns.push(
        { id: `${fortId}-sword-1`, kind: 'bandit_swordsman', tx: loc.tx - 2.0, ty: loc.ty + 2.6 },
        { id: `${fortId}-sword-2`, kind: 'bandit_swordsman', tx: loc.tx + 2.0, ty: loc.ty + 2.6 },
        { id: `${fortId}-sword-3`, kind: 'bandit_swordsman', tx: loc.tx, ty: loc.ty + 1.3 },
        { id: `${fortId}-archer-1`, kind: 'bandit_archer', tx: loc.tx - 2.8, ty: loc.ty - 1.0 },
        { id: `${fortId}-archer-2`, kind: 'bandit_archer', tx: loc.tx + 2.8, ty: loc.ty - 1.0 },
      );
      if (isPrimary) {
        enemySpawns.push({ id: 'bandit-king', kind: 'bandit_king', tx: loc.tx, ty: loc.ty - 0.9 });
      } else {
        enemySpawns.push({ id: `${fortId}-xbow-lead`, kind: 'bandit_crossbowman', tx: loc.tx, ty: loc.ty - 1.0 });
      }
    }

    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);
    if (isPrimary) {
      lootChests.push({
        id: 'bandit-fortress-chest',
        label: isStone ? "Warlord Citadel's Vault" : "Bandit King's Treasure Chest",
        tx: loc.tx,
        ty: minTy + 2.4,
        items: [
          ['steel_sword', 1],
          ['iron_ingot', isStone ? 10 : 6],
          ['iron_ore', isStone ? 16 : 10],
          ['timber_log', 18],
          ['rough_stone', isStone ? 24 : 14],
          ['roasted_meat', 5],
        ],
      });
      if (isStone) {
        lootChests.push({
          id: 'bandit-citadel-armory',
          label: 'Stone Citadel Armory Chest',
          tx: loc.tx + 2.6,
          ty: minTy + 2.6,
          items: [
            ['steel_pickaxe', 1],
            ['iron_ingot', 8],
            ['root_stew', 4],
            ['berry_tart', 4],
            ['wild_hide', 10],
          ],
        });
      }
    } else {
      lootChests.push({
        id: `bandit-${fortId}-chest`,
        label: isStone ? `${dir} Stone Keep Chest` : `${dir} Timber Fort Chest`,
        tx: loc.tx,
        ty: minTy + 2.4,
        items: [
          ['iron_axe', 1],
          ['iron_ingot', isStone ? 9 : 6],
          ['rough_stone', isStone ? 20 : 12],
          ['roasted_meat', 4],
        ],
      });
    }

    pois.push({
      id: isPrimary ? 'bandit_fortress_ne' : `poi-${fortId}`,
      name: isPrimary
        ? isStone
          ? "Bandit King's Stone Citadel"
          : "Bandit King's Fortress"
        : isStone
          ? `${dir} Stone Bastion`
          : `${dir} Timber Fort`,
      description: isStone
        ? `Massive stone-walled fortress in the ${dir.toLowerCase()} wilds — garrisoned by Bandit Heavy Knights, Crossbowmen${isPrimary ? ' & the Bandit King!' : '!'}`
        : `Walled timber stronghold in the ${dir.toLowerCase()} wilds — guarded by Swordsmen, Archers${isPrimary ? ' & the Bandit King!' : '!'}`,
      category: 'danger',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: isStone ? 14.5 : 12.0,
    });

    return { tx: loc.tx, ty: loc.ty, gateTx, gateTy };
  };

  // 3A. Mid-Ring Captive Outpost (holding Elara along Sector 0 approach!)
  const captiveCamp = placeInSector(baseRotation + rng.range(-0.18, 0.18), 0.24, 0.34, 0.44, 8.5, false);
  const captiveTx = roundHalf(captiveCamp.tx - 1.3);
  const captiveTy = roundHalf(captiveCamp.ty + 0.2);
  clearingPads.push({ cx: captiveCamp.tx, cy: captiveCamp.ty, rx: 4.1, ry: 3.7, stoneCore: false });
  treeExclusionCircles.push({ cx: captiveCamp.tx, cy: captiveCamp.ty, rx: 5.4, ry: 5.4 });
  structureProps.push(
    { id: 'bandit-outpost-fire', kind: 'campfire', tx: captiveCamp.tx + 0.4, ty: captiveCamp.ty + 0.0, anchorX: 0.5, anchorY: 0.92, depthBias: 20 },
    { id: 'bandit-outpost-supplies', kind: 'campSupplies', tx: captiveCamp.tx - 1.8, ty: captiveCamp.ty - 1.8, anchorX: 0.5, anchorY: 0.92 },
    { id: 'bandit-captive-post', kind: 'captivePost', tx: captiveTx + 0.45, ty: captiveTy - 0.15, anchorX: 0.5, anchorY: 0.92, depthBias: 12 },
  );
  if (rng.next() < 0.5) {
    for (const ox of [-1.4, 1.2]) {
      structureProps.push({
        id: `captive-screen-${ox}`,
        kind: 'palisadeWall',
        tx: captiveCamp.tx + ox,
        ty: captiveCamp.ty - 3.4,
        anchorX: 0.5,
        anchorY: 0.8,
        depthBias: 8,
      });
    }
    wallRects.push({
      minTx: captiveCamp.tx - 2.8,
      maxTx: captiveCamp.tx + 2.6,
      minTy: captiveCamp.ty - 3.75,
      maxTy: captiveCamp.ty - 3.05,
    });
  }
  enemySpawns.push(
    { id: 'bandit-outpost-1', kind: 'bandit_scout', tx: captiveCamp.tx + 0.8, ty: captiveCamp.ty + 1.2 },
    { id: 'bandit-outpost-2', kind: 'bandit_scout', tx: captiveCamp.tx + 2.0, ty: captiveCamp.ty - 0.4 },
  );
  const outpostDir = compassLabelFromScreen(captiveCamp.dxScr, captiveCamp.dyScr);
  pois.push({
    id: 'bandit_outpost_ne',
    name: `${outpostDir} Scout Outpost`,
    description: 'Roadside scout camp where bandits hold a captive traveler.',
    category: 'danger',
    tx: captiveCamp.tx,
    ty: captiveCamp.ty,
    discoverRadius: 9.0,
  });

  // 3B. Primary Outer-Ring Fortress
  const primaryFort = stampFortress('fort-primary', true, primaryIsStoneFort, baseRotation);
  roads.push(
    ...buildCurvedRoad(rng, cx, cy, captiveCamp.tx, captiveCamp.ty, 1, 0.12),
    ...buildCurvedRoad(rng, captiveCamp.tx, captiveCamp.ty, primaryFort.gateTx, primaryFort.gateTy + 1.8, 1, 0.13),
  );

  if (hasSecondaryFort) {
    const secFort = stampFortress('fort-secondary', false, secondaryIsStone, baseRotation + Math.PI);
    roads.push(...buildCurvedRoad(rng, cx, cy, secFort.gateTx, secFort.gateTy + 1.8, 1, 0.14));
  }

  // 3C. Variable Count (2–4) & Random Shapes of Raider Camps
  const shapesPool: readonly RaiderCampShape[] = [
    'l_stockade',
    'horseshoe_stockade',
    'toll_roadblock',
    'east_bastion',
    'open_outpost',
  ];
  const shuffledThemes = rng.shuffle(RAIDER_LOOT_THEMES);

  const ironRidgeAngle = baseRotation + Math.PI * 1.48;
  const timberGladeAngle = baseRotation + Math.PI * 0.52;
  const ironRidge = placeInSector(ironRidgeAngle, 0.3, 0.34, 0.48, 8.2, false);
  const timberGlade = placeInSector(timberGladeAngle, 0.3, 0.33, 0.46, 8.0, false);

  for (let i = 0; i < raiderCampCount; i++) {
    const frac = (i + 1) / (raiderCampCount + 1);
    const campAngle = baseRotation + frac * Math.PI * 2;
    const loc = placeInSector(campAngle, 0.36, 0.54, 0.84, 10.2, true);
    const shape = rng.pick(shapesPool);
    const theme = shuffledThemes[i % shuffledThemes.length];
    const campId = `raider-${i + 1}`;
    const dir = compassLabelFromScreen(loc.dxScr, loc.dyScr);

    clearingPads.push({ cx: loc.tx, cy: loc.ty, rx: 4.7, ry: 4.3, stoneCore: shape !== 'open_outpost' });
    treeExclusionCircles.push({ cx: loc.tx, cy: loc.ty, rx: 6.5, ry: 6.5 });

    if (shape === 'l_stockade') {
      for (const ox of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.6, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 3.6, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.0, maxTx: loc.tx + 4.4, minTy: loc.ty - 3.95, maxTy: loc.ty - 3.25 },
        { minTx: loc.tx - 3.95, maxTx: loc.tx - 3.25, minTy: loc.ty - 3.95, maxTy: loc.ty + 4.4 },
      );
    } else if (shape === 'horseshoe_stockade') {
      for (const ox of [-2.8, 0.0, 2.8]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.8, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.4, 0.4, 3.0]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 4.0, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
        structureProps.push({ id: `${campId}-ne-${oy}`, kind: 'palisadeWall', tx: loc.tx + 4.2, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.4, maxTx: loc.tx + 4.6, minTy: loc.ty - 4.15, maxTy: loc.ty - 3.45 },
        { minTx: loc.tx - 4.35, maxTx: loc.tx - 3.65, minTy: loc.ty - 4.15, maxTy: loc.ty + 4.4 },
        { minTx: loc.tx + 3.85, maxTx: loc.tx + 4.55, minTy: loc.ty - 4.15, maxTy: loc.ty + 4.4 },
      );
    } else if (shape === 'toll_roadblock') {
      structureProps.push(
        { id: `${campId}-wl`, kind: 'palisadeWall', tx: loc.tx - 2.4, ty: loc.ty - 3.2, anchorX: 0.5, anchorY: 0.804, depthBias: 8 },
        { id: `${campId}-wr`, kind: 'palisadeWall', tx: loc.tx + 3.4, ty: loc.ty - 3.2, anchorX: 0.5, anchorY: 0.804, depthBias: 8 },
      );
      for (const oy of [-2.0, 0.8, 3.4]) {
        structureProps.push({ id: `${campId}-sw-${oy}`, kind: 'palisadeWall', tx: loc.tx - 3.6, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 4.0, maxTx: loc.tx - 0.8, minTy: loc.ty - 3.55, maxTy: loc.ty - 2.85 },
        { minTx: loc.tx + 1.8, maxTx: loc.tx + 5.0, minTy: loc.ty - 3.55, maxTy: loc.ty - 2.85 },
        { minTx: loc.tx - 3.95, maxTx: loc.tx - 3.25, minTy: loc.ty - 3.55, maxTy: loc.ty + 4.8 },
      );
    } else if (shape === 'east_bastion') {
      for (const ox of [-2.2, 0.6, 3.2]) {
        structureProps.push({ id: `${campId}-nw-${ox}`, kind: 'palisadeWall', tx: loc.tx + ox, ty: loc.ty - 3.6, anchorX: 0.5, anchorY: 0.804, depthBias: 8 });
      }
      for (const oy of [-2.2, 0.6, 3.2]) {
        structureProps.push({ id: `${campId}-ne-${oy}`, kind: 'palisadeWall', tx: loc.tx + 4.2, ty: loc.ty + oy, anchorX: 0.5, anchorY: 0.804, flipX: true, depthBias: 8 });
      }
      wallRects.push(
        { minTx: loc.tx - 3.8, maxTx: loc.tx + 4.6, minTy: loc.ty - 3.95, maxTy: loc.ty - 3.25 },
        { minTx: loc.tx + 3.85, maxTx: loc.tx + 4.55, minTy: loc.ty - 3.95, maxTy: loc.ty + 4.6 },
      );
    }

    structureProps.push(
      { id: `${campId}-fire`, kind: 'campfire', tx: loc.tx + 0.2, ty: loc.ty + 0.2, anchorX: 0.5, anchorY: 0.92, depthBias: 20 },
      { id: `${campId}-supplies`, kind: 'campSupplies', tx: loc.tx + 1.8, ty: loc.ty - 1.4, anchorX: 0.5, anchorY: 0.92 },
      { id: `${campId}-bench`, kind: 'campBench', tx: loc.tx - 1.6, ty: loc.ty + 1.4, anchorX: 0.5, anchorY: 0.92 },
    );

    const distFromCenter = Math.hypot(loc.tx - cx, loc.ty - cy);
    const hasEliteLead = distFromCenter > 38 && rng.next() < 0.55;
    enemySpawns.push(
      { id: `${campId}-sword-1`, kind: hasEliteLead ? 'bandit_knight' : 'bandit_swordsman', tx: loc.tx + 1.2, ty: loc.ty + 1.4 },
      { id: `${campId}-sword-2`, kind: 'bandit_swordsman', tx: loc.tx - 1.2, ty: loc.ty + 1.2 },
      { id: `${campId}-range-1`, kind: hasEliteLead ? 'bandit_crossbowman' : 'bandit_archer', tx: loc.tx + 0.4, ty: loc.ty - 1.4 },
    );
    if (shape === 'horseshoe_stockade' || rng.next() < 0.45) {
      enemySpawns.push({ id: `${campId}-range-2`, kind: 'bandit_archer', tx: loc.tx + 2.2, ty: loc.ty - 0.2 });
    }

    lootChests.push({
      id: `bandit-camp-${i + 1}-chest`,
      label: `${dir} ${theme.nameSuffix} Chest`,
      tx: loc.tx - 0.8,
      ty: loc.ty - 1.4,
      items: theme.items,
    });

    pois.push({
      id: `poi-${campId}`,
      name: `${dir} ${theme.nameSuffix}`,
      description: theme.description,
      category: 'danger',
      tx: loc.tx,
      ty: loc.ty,
      discoverRadius: 10.5,
    });

    if (i === 0) {
      roads.push(
        ...buildCurvedRoad(rng, cx, cy, timberGlade.tx, timberGlade.ty, 0, 0.14),
        ...buildCurvedRoad(rng, timberGlade.tx, timberGlade.ty, loc.tx, loc.ty, 1, 0.12),
      );
    } else if (i === raiderCampCount - 1) {
      roads.push(
        ...buildCurvedRoad(rng, cx, cy, ironRidge.tx, ironRidge.ty, 0, 0.12),
        ...buildCurvedRoad(rng, ironRidge.tx, ironRidge.ty, loc.tx, loc.ty, 1, 0.12),
      );
    } else {
      roads.push(...buildCurvedRoad(rng, cx, cy, loc.tx, loc.ty, 0, 0.14));
    }
  }

  return { captiveTx, captiveTy, ironRidge, timberGlade };
}
