import type { Graphics } from 'pixi.js';
import type { CameraBounds } from '../../engine/camera';
import { tileToScreen } from '../../engine/iso';
import { PALETTE, type Season } from '../../engine/palette';
import {
  sampleElevationAt,
  sampleProceduralWaterAt,
  type FortressOutlineSpec,
  type GeneratedWorldBlueprint,
  type WaterBodySpec,
} from '../../sim/worldGen';
import type { PlayerWallColliderRect, WalkableDockRect } from './collision';
import { isMinablePropKind, type BuildingDoorway, type GroundKind, type SpawnedProp } from './types';

/** Renders diegetic 2–3 stage pixel-art cracks carved onto damaged trees, stumps, logs, bushes, boulders & iron ore */
export function drawPropDamageCracks(damageBarLayer: Graphics, sp: SpawnedProp): void {
  const hitsTaken = sp.maxHp - sp.hp;
  const isRock = isMinablePropKind(sp.def.kind);
  const isStump = sp.def.kind === 'treeStump';
  const isLog = sp.def.kind === 'fallenLog';
  const isBush = sp.def.kind === 'berryBush' || sp.def.kind === 'berryBushEmpty';
  const shakeDx = sp.sprite.x - sp.baseX;
  const baseCx = sp.colRx > 0 ? sp.colX : sp.baseX;
  const baseCy = sp.colRx > 0 ? sp.colY : sp.baseY - 8;
  const cx = Math.round(baseCx + shakeDx);
  const cy = Math.round(baseCy - (isRock ? 13 : isStump ? 8 : isLog ? 5 : isBush ? 8 : 10));

  if (isRock) {
    const stage = sp.maxHp >= 4 ? Math.min(3, hitsTaken) : Math.min(2, hitsTaken);
    const chipCol = sp.def.kind === 'ironOreNode' ? PALETTE.ivory : PALETTE.plasterBase;
    damageBarLayer.rect(cx - 2, cy - 7, 1, 4).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 1, cy - 4, 2, 2).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx, cy - 2, 1, 4).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 1, cy - 6, 1, 2).fill({ color: chipCol });
    damageBarLayer.rect(cx + 1, cy - 2, 1, 2).fill({ color: chipCol });

    if (stage >= 2) {
      damageBarLayer.rect(cx - 7, cy - 3, 5, 1).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 10, cy - 2, 4, 1).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 9, cy - 1, 3, 1).fill({ color: chipCol });
      damageBarLayer.rect(cx + 1, cy - 1, 5, 1).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 5, cy, 4, 1).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 4, cy + 1, 3, 1).fill({ color: chipCol });
      damageBarLayer.rect(cx - 1, cy + 2, 2, 4).fill({ color: PALETTE.ink });
    }
    if (stage >= 3) {
      damageBarLayer.rect(cx - 5, cy + 1, 4, 2).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 4, cy + 2, 3, 1).fill({ color: PALETTE.brickLight });
      damageBarLayer.rect(cx + 4, cy - 6, 1, 4).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 5, cy - 5, 1, 2).fill({ color: chipCol });
      damageBarLayer.rect(cx - 7, cy - 7, 2, 3).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 2, cy + 3, 5, 1).fill({ color: PALETTE.ink });
    }
  } else if (isStump) {
    damageBarLayer.rect(cx - 5, cy - 1, 4, 1).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 1, cy, 4, 1).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx + 2, cy + 1, 4, 1).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 4, cy, 3, 1).fill({ color: PALETTE.dirtLight });
    damageBarLayer.rect(cx, cy + 1, 3, 1).fill({ color: PALETTE.dirtLight });
  } else if (isLog) {
    const stage = hitsTaken >= 2 ? 2 : 1;
    damageBarLayer.rect(cx - 3, cy - 4, 2, 7).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 2, cy - 3, 1, 5).fill({ color: PALETTE.dirtLight });
    damageBarLayer.rect(cx - 1, cy - 2, 2, 4).fill({ color: PALETTE.ink });
    if (stage >= 2) {
      damageBarLayer.rect(cx - 5, cy - 5, 5, 9).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 4, cy - 4, 3, 7).fill({ color: PALETTE.dirtLight });
      damageBarLayer.rect(cx - 3, cy - 3, 2, 4).fill({ color: PALETTE.ivory });
      damageBarLayer.rect(cx + 2, cy - 2, 4, 2).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 9, cy + 1, 4, 2).fill({ color: PALETTE.ink });
    }
  } else if (isBush) {
    damageBarLayer.rect(cx - 5, cy - 2, 4, 2).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 2, cy, 5, 2).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 4, cy - 1, 3, 1).fill({ color: PALETTE.woodLight });
    damageBarLayer.rect(cx - 1, cy + 1, 3, 1).fill({ color: PALETTE.woodLight });
  } else {
    const stage = sp.maxHp <= 2 ? 2 : hitsTaken >= 2 ? 2 : 1;
    damageBarLayer.rect(cx - 6, cy - 1, 5, 3).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx - 5, cy, 4, 1).fill({ color: PALETTE.dirtLight });
    damageBarLayer.rect(cx - 1, cy - 2, 2, 1).fill({ color: PALETTE.ink });
    damageBarLayer.rect(cx, cy + 2, 2, 1).fill({ color: PALETTE.ink });

    if (stage >= 2) {
      damageBarLayer.rect(cx - 6, cy - 1, 10, 3).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 5, cy, 7, 2).fill({ color: PALETTE.dirtLight });
      damageBarLayer.rect(cx - 4, cy, 4, 1).fill({ color: PALETTE.ivory });
      damageBarLayer.rect(cx + 3, cy - 3, 1, 2).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 4, cy - 5, 1, 2).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx - 1, cy + 2, 2, 3).fill({ color: PALETTE.ink });
      damageBarLayer.rect(cx + 2, cy + 2, 1, 3).fill({ color: PALETTE.ink });
    }
  }
}

/** Renders F3 Debug Hitbox Overlay across water shorelines, props, doorways, caves, walls & gates */
export function drawWorldDebugHitboxes(
  debugHitboxLayer: Graphics,
  blueprint: GeneratedWorldBlueprint,
  spawnedProps: readonly SpawnedProp[],
  doorways: readonly BuildingDoorway[],
  openGateIds: ReadonlySet<string>,
  playerScreenX: number,
  playerScreenY: number,
  playerWallRects: readonly PlayerWallColliderRect[] = [],
  walkableDockRects: readonly WalkableDockRect[] = [],
): void {
  for (const wb of blueprint.waterBodies) {
    if (wb.kind === 'ocean') {
      // Fast local scan around player for ocean surf-line debug dots
      const pTile = tileToScreen(0, 0, 0);
      void pTile;
      const centerTx = playerScreenX / 48 + playerScreenY / 24;
      const centerTy = playerScreenY / 24 - playerScreenX / 48;
      for (let ty = Math.floor(centerTy - 22); ty <= Math.ceil(centerTy + 22); ty += 1) {
        for (let tx = Math.floor(centerTx - 22); tx <= Math.ceil(centerTx + 22); tx += 1) {
          const ws = sampleProceduralWaterAt(blueprint.waterBodies, tx, ty, blueprint.seedHash);
          if (ws.body?.kind === 'ocean' && ws.inWater && ws.depth < 0.14) {
            const pt = tileToScreen(tx, ty, 0);
            if (Math.abs(pt.x - playerScreenX) <= 860 && Math.abs(pt.y - playerScreenY) <= 580) {
              debugHitboxLayer.rect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2).fill({ color: 0x52c8e8, alpha: 0.9 });
            }
          }
        }
      }
      continue;
    }
    const wScr = tileToScreen(wb.centerTx, wb.centerTy, 0);
    if (Math.abs(wScr.x - playerScreenX) > 950 || Math.abs(wScr.y - playerScreenY) > 650) continue;
    const rMax = Math.ceil(wb.boundRadius + 1);
    for (let ty = Math.floor(wb.centerTy - rMax); ty <= Math.ceil(wb.centerTy + rMax); ty += 0.5) {
      for (let tx = Math.floor(wb.centerTx - rMax); tx <= Math.ceil(wb.centerTx + rMax); tx += 0.5) {
        const ws = sampleProceduralWaterAt(blueprint.waterBodies, tx, ty, blueprint.seedHash);
        if (ws.inWater && ws.depth < 0.14) {
          const pt = tileToScreen(tx, ty, 0);
          debugHitboxLayer.rect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2).fill({ color: 0x52c8e8, alpha: 0.9 });
        }
      }
    }
  }

  for (const sp of spawnedProps) {
    if (sp.removed || sp.colRx <= 0) continue;
    const elevPx = Math.round(sampleElevationAt(blueprint.terraces, sp.def.tx, sp.def.ty) * 24);
    debugHitboxLayer.ellipse(sp.colX, sp.colY - elevPx, sp.colRx, sp.colRy).stroke({ color: 0xeab444, width: 1, alpha: 0.9 });
  }
  for (const d of doorways) {
    debugHitboxLayer
      .ellipse(d.doorWorldX, d.doorWorldY, d.triggerRadiusPx, d.triggerRadiusPx / 1.6)
      .stroke({ color: 0xff7733, width: 1, alpha: 0.95 });
  }
  for (const c of blueprint.caveEntrances) {
    const cp = tileToScreen(c.exitReturnTx - 0.35, c.exitReturnTy - 0.35, 0);
    debugHitboxLayer.ellipse(cp.x, cp.y, 44, 24).stroke({ color: 0xff7733, width: 1.5, alpha: 0.95 });
  }
  for (const tr of blueprint.terraces) {
    const p1 = tileToScreen(tr.minTx, tr.minTy, tr.elevation);
    const p2 = tileToScreen(tr.maxTx, tr.minTy, tr.elevation);
    const p3 = tileToScreen(tr.maxTx, tr.maxTy, tr.elevation);
    const p4 = tileToScreen(tr.minTx, tr.maxTy, tr.elevation);
    debugHitboxLayer.poly([p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p4.x, p4.y]).stroke({ color: 0x92c8c8, width: 1.4, alpha: 0.88 });
  }

  const drawTileRectWire = (minTx: number, maxTx: number, minTy: number, maxTy: number, color: number) => {
    const p1 = tileToScreen(minTx, minTy, 0);
    const p2 = tileToScreen(maxTx, minTy, 0);
    const p3 = tileToScreen(maxTx, maxTy, 0);
    const p4 = tileToScreen(minTx, maxTy, 0);
    debugHitboxLayer.poly([p1.x, p1.y, p2.x, p2.y, p3.x, p3.y, p4.x, p4.y]).stroke({ color, width: 1.5, alpha: 0.95 });
  };
  for (const w of blueprint.wallRects) {
    const col = w.gateId ? (openGateIds.has(w.gateId) ? 0x62f28a : 0xff5a5a) : 0xeab444;
    drawTileRectWire(w.minTx, w.maxTx, w.minTy, w.maxTy, col);
  }
  for (const w of playerWallRects) {
    const col = w.isPlayerGate ? (w.isOpen ? 0x62f28a : 0xff5a5a) : 0xeab444;
    drawTileRectWire(w.minTx, w.maxTx, w.minTy, w.maxTy, col);
  }
  for (const d of walkableDockRects) {
    drawTileRectWire(d.minTx, d.maxTx, d.minTy, d.maxTy, 0x92c8c8);
  }
}

export function buildCartographySnapshot(
  season: Season,
  bounds: CameraBounds,
  pondTile: { tx: number; ty: number },
  blueprint: GeneratedWorldBlueprint,
  spawnedProps: readonly SpawnedProp[],
  sampleGroundAtWorld: (wx: number, wy: number) => GroundKind,
): {
  season: Season;
  bounds: CameraBounds;
  pondTile: { tx: number; ty: number };
  waterBodies: readonly WaterBodySpec[];
  seedHash: number;
  worldSeed: string;
  fortressOutlines: readonly FortressOutlineSpec[];
  sampleGroundAtWorld: (wx: number, wy: number) => GroundKind;
  trees: Array<{ tx: number; ty: number; isYoung: boolean }>;
} {
  const trees: Array<{ tx: number; ty: number; isYoung: boolean }> = [];
  for (const sp of spawnedProps) {
    if (sp.removed) continue;
    const k = sp.def.kind;
    if (k === 'forestOak' || k === 'forestWoodland' || k === 'forestPine' || k === 'cypressTree' || k === 'youngTree') {
      trees.push({ tx: sp.def.tx, ty: sp.def.ty, isYoung: k === 'youngTree' });
    }
  }
  return {
    season,
    bounds,
    pondTile,
    waterBodies: blueprint.waterBodies,
    seedHash: blueprint.seedHash,
    worldSeed: blueprint.seed,
    fortressOutlines: blueprint.fortressOutlines,
    sampleGroundAtWorld,
    trees,
  };
}
