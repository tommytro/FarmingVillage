import type { FacingDir } from '../art/playerSprites';
import type { Season } from '../engine/palette';
import type { ItemId } from './items';
import { findOceanCoastPoint, pureHash2D, sampleProceduralWaterAt } from './worldgen/math';
import type { WaterBodySpec } from './worldgen/types';

/**
 * Pure TypeScript Fishing, Lake Spots & Rowboat Simulation (`src/sim/`).
 * Zero PixiJS / DOM dependencies — solo-first, multiplayer & headless server ready!
 */

export type FishItemId =
  | 'brook_trout'
  | 'pond_perch'
  | 'highland_salmon'
  | 'silver_pike'
  | 'highland_cod'
  | 'sea_bass';
export type FishingPhase = 'idle' | 'casting' | 'waiting' | 'biting' | 'reeling';

export interface FishSpeciesMeta {
  readonly id: FishItemId;
  readonly name: string;
  readonly xpReward: number;
  /** Higher values move faster / dart more often during reeling */
  readonly fightSpeed: number;
  readonly minTargetInterval: number;
  readonly maxTargetInterval: number;
  readonly minWaitSec: number;
  readonly maxWaitSec: number;
  readonly biteWindowSec: number;
}

export const FISH_SPECIES: Record<FishItemId, FishSpeciesMeta> = {
  brook_trout: {
    id: 'brook_trout',
    name: 'Brook Trout',
    xpReward: 12,
    fightSpeed: 0.42,
    minTargetInterval: 1.1,
    maxTargetInterval: 1.9,
    minWaitSec: 1.5,
    maxWaitSec: 2.8,
    biteWindowSec: 2.3,
  },
  pond_perch: {
    id: 'pond_perch',
    name: 'Golden Perch',
    xpReward: 14,
    fightSpeed: 0.5,
    minTargetInterval: 0.95,
    maxTargetInterval: 1.75,
    minWaitSec: 1.6,
    maxWaitSec: 3.0,
    biteWindowSec: 2.2,
  },
  highland_salmon: {
    id: 'highland_salmon',
    name: 'Highland Salmon',
    xpReward: 20,
    fightSpeed: 0.68,
    minTargetInterval: 0.72,
    maxTargetInterval: 1.35,
    minWaitSec: 1.8,
    maxWaitSec: 3.2,
    biteWindowSec: 2.0,
  },
  silver_pike: {
    id: 'silver_pike',
    name: 'Silver Lake Pike',
    xpReward: 28,
    fightSpeed: 0.82,
    minTargetInterval: 0.58,
    maxTargetInterval: 1.12,
    minWaitSec: 2.0,
    maxWaitSec: 3.4,
    biteWindowSec: 1.9,
  },
  highland_cod: {
    id: 'highland_cod',
    name: 'Highland Ocean Cod',
    xpReward: 18,
    fightSpeed: 0.56,
    minTargetInterval: 0.88,
    maxTargetInterval: 1.6,
    minWaitSec: 1.6,
    maxWaitSec: 2.9,
    biteWindowSec: 2.2,
  },
  sea_bass: {
    id: 'sea_bass',
    name: 'Silver Sea Bass',
    xpReward: 24,
    fightSpeed: 0.72,
    minTargetInterval: 0.68,
    maxTargetInterval: 1.25,
    minWaitSec: 1.8,
    maxWaitSec: 3.2,
    biteWindowSec: 2.0,
  },
};

export interface FishingSpotRecord {
  id: string;
  waterBodyId: string;
  waterKind: 'pond' | 'lake' | 'ocean';
  tx: number;
  ty: number;
  depth: number;
  shimmerPhase: number;
  cooldown: number;
  active: boolean;
}

export interface BoatRecord {
  id: string;
  name: string;
  waterBodyId: string;
  tx: number;
  ty: number;
  facing: FacingDir;
  bobPhase: number;
}

export interface ActiveFishingSession {
  phase: Exclude<FishingPhase, 'idle'>;
  rodItemId: ItemId;
  fishPower: number;
  bobberTx: number;
  bobberTy: number;
  waterBodyId: string;
  waterKind: 'pond' | 'lake' | 'ocean';
  depth: number;
  onDock: boolean;
  dockTier: number;
  inBoat: boolean;
  spotId: string | null;
  timer: number;
  waitDuration: number;
  biteWindow: number;
  targetFish: FishItemId;
  fishPos: number;
  fishVel: number;
  fishTarget: number;
  fishTargetTimer: number;
  barPos: number;
  barWidth: number;
  progress: number;
  bonusTreasure: ItemId | null;
  bonusCoins: number;
}

export interface FishingSaveState {
  boats: BoatRecord[];
  boardedBoatId: string | null;
  totalCaught: number;
  caughtBySpecies: Partial<Record<FishItemId, number>>;
  nextBoatCounter: number;
}

export interface StartCastOptions {
  rodItemId: ItemId;
  fishPower: number;
  bobberTx: number;
  bobberTy: number;
  waterBodies: readonly WaterBodySpec[];
  seedHash: number;
  onDock: boolean;
  dockTier: number;
  inBoat: boolean;
  season: Season;
  isRaining: boolean;
}

export type FishingTickEvent =
  | { event: 'none' }
  | { event: 'bite'; fishId: FishItemId; bobberTx: number; bobberTy: number }
  | { event: 'missed'; message: string }
  | { event: 'escaped'; message: string }
  | { event: 'cancelled'; message: string }
  | {
      event: 'caught';
      fishId: FishItemId;
      xpReward: number;
      bonusTreasure: ItemId | null;
      bonusCoins: number;
      bobberTx: number;
      bobberTy: number;
    };

export const FISHING_SPOT_RESPAWN_SEC = 45;
export const MAX_FISHING_CAST_RANGE = 5.4;

export function isFishItemId(itemId: ItemId): itemId is FishItemId {
  return (
    itemId === 'brook_trout' ||
    itemId === 'pond_perch' ||
    itemId === 'highland_salmon' ||
    itemId === 'silver_pike' ||
    itemId === 'highland_cod' ||
    itemId === 'sea_bass'
  );
}

/** Shared pure-TS fish species roll used by player fishing and NPC Fishers */
export function rollFishSpecies(
  waterKind: 'pond' | 'lake' | 'ocean',
  depth: number,
  onDock: boolean,
  dockTier: number,
  inBoat: boolean,
  nearSpot: boolean,
  fishPower: number,
  rng: () => number = Math.random,
): FishItemId {
  const r = rng();
  const isDeep = depth >= 0.45;
  const highTierBonus = (onDock ? (dockTier >= 2 ? 0.16 : 0.08) : 0) + (inBoat ? 0.12 : 0) + (nearSpot ? 0.1 : 0) + (fishPower - 1) * 0.08;

  if (waterKind === 'ocean') {
    const bassChance = Math.min(0.45, (isDeep ? 0.28 : 0.18) + highTierBonus * 0.55);
    const salmonChance = Math.min(0.32, 0.14 + highTierBonus * 0.25);
    const pikeChance = isDeep ? Math.min(0.16, 0.05 + (fishPower - 1) * 0.05) : 0;
    if (r < pikeChance) return 'silver_pike';
    if (r < pikeChance + bassChance) return 'sea_bass';
    if (r < pikeChance + bassChance + salmonChance) return 'highland_salmon';
    return 'highland_cod';
  }

  if (waterKind === 'lake' && (isDeep || inBoat || dockTier >= 2)) {
    const pikeChance = Math.min(0.42, (isDeep ? 0.2 : 0.1) + highTierBonus * 0.65);
    const salmonChance = Math.min(0.48, 0.28 + highTierBonus * 0.4);
    if (r < pikeChance) return 'silver_pike';
    if (r < pikeChance + salmonChance) return 'highland_salmon';
    return r < 0.88 ? 'pond_perch' : 'brook_trout';
  }

  if (waterKind === 'lake') {
    const salmonChance = Math.min(0.36, 0.14 + highTierBonus * 0.45);
    const pikeChance = Math.min(0.16, 0.04 + highTierBonus * 0.28);
    if (r < pikeChance) return 'silver_pike';
    if (r < pikeChance + salmonChance) return 'highland_salmon';
    return r < 0.72 ? 'pond_perch' : 'brook_trout';
  }

  // Woodland & Camp Ponds: welcoming early catches + occasional salmon from Docks/Spots
  const pondPike = dockTier >= 2 && isDeep ? Math.min(0.12, 0.04 + (fishPower - 1) * 0.04) : 0;
  const pondSalmon = onDock || nearSpot || inBoat ? Math.min(0.28, 0.08 + highTierBonus * 0.45) : 0.03;
  if (r < pondPike) return 'silver_pike';
  if (r < pondPike + pondSalmon) return 'highland_salmon';
  return r < 0.56 ? 'brook_trout' : 'pond_perch';
}

export class FishingManager {
  spots: FishingSpotRecord[] = [];
  boats: BoatRecord[] = [];
  boardedBoatId: string | null = null;
  session: ActiveFishingSession | null = null;
  totalCaught = 0;
  caughtBySpecies: Partial<Record<FishItemId, number>> = {};
  private nextBoatCounter = 1;

  constructor(waterBodies: readonly WaterBodySpec[], seedHash: number) {
    this.rebuildWaterSpots(waterBodies, seedHash);
  }

  rebuildWaterSpots(waterBodies: readonly WaterBodySpec[], seedHash: number): void {
    this.spots = [];
    const salt = (seedHash & 0xffff) + 409;

    for (let wi = 0; wi < waterBodies.length; wi++) {
      const wb = waterBodies[wi];
      if (wb.kind === 'ocean' && wb.ocean) {
        const alongOffsets = [-920, -560, -210, 160, 520, 880];
        for (let oi = 0; oi < alongOffsets.length; oi++) {
          const alongMax = wb.ocean.side === 'south' ? 1050 : 640;
          const along = Math.max(-alongMax, Math.min(alongMax, alongOffsets[oi]));
          const seaOffset = oi % 2 === 0 ? 70 : 195;
          const pt = findOceanCoastPoint(wb.ocean, 90, 90, along, seedHash, seaOffset);
          const sample = sampleProceduralWaterAt(waterBodies, pt.tx, pt.ty, seedHash);
          if (!sample.inWater) continue;
          this.spots.push({
            id: `fish-spot-ocean-${oi + 1}`,
            waterBodyId: wb.id,
            waterKind: 'ocean',
            tx: pt.tx,
            ty: pt.ty,
            depth: sample.depth,
            shimmerPhase: oi * 1.15,
            cooldown: 0,
            active: true,
          });
        }
        continue;
      }
      const targetCount = wb.kind === 'lake' ? 4 : 2;
      const maxR = wb.boundRadius;
      let placed = 0;

      for (let attempt = 0; attempt < 90 && placed < targetCount; attempt++) {
        const wantDeep = wb.kind === 'lake' ? placed >= 1 : placed === 1;
        const a = pureHash2D(wi + 3, attempt + 11, salt) * Math.PI * 2;
        const rFrac = wantDeep
          ? 0.08 + pureHash2D(wi + 7, attempt + 23, salt) * 0.42
          : 0.25 + pureHash2D(wi + 13, attempt + 31, salt) * 0.55;
        const tx = wb.centerTx + Math.cos(a) * maxR * rFrac;
        const ty = wb.centerTy + Math.sin(a) * maxR * rFrac;
        const sample = sampleProceduralWaterAt(waterBodies, tx, ty, seedHash);
        if (!sample.inWater || sample.body?.id !== wb.id) continue;
        if (wantDeep && sample.depth < (wb.kind === 'lake' ? 0.36 : 0.16)) continue;
        if (sample.depth < 0.08) continue;
        const tooClose = this.spots.some((s) => Math.hypot(s.tx - tx, s.ty - ty) < (wb.kind === 'lake' ? 2.6 : 1.7));
        if (tooClose) continue;

        this.spots.push({
          id: `fish-spot-${wb.id}-${placed + 1}`,
          waterBodyId: wb.id,
          waterKind: wb.kind,
          tx,
          ty,
          depth: sample.depth,
          shimmerPhase: pureHash2D(wi, placed + 5, salt) * Math.PI * 2,
          cooldown: 0,
          active: true,
        });
        placed++;
      }

      // Fallback center spot so every water body is guaranteed >= 1 fishing spot
      if (placed === 0) {
        const cSample = sampleProceduralWaterAt(waterBodies, wb.centerTx, wb.centerTy, seedHash);
        if (cSample.inWater) {
          this.spots.push({
            id: `fish-spot-${wb.id}-fallback`,
            waterBodyId: wb.id,
            waterKind: wb.kind,
            tx: wb.centerTx,
            ty: wb.centerTy,
            depth: cSample.depth,
            shimmerPhase: wi * 1.3,
            cooldown: 0,
            active: true,
          });
        }
      }
    }
  }

  findActiveSpotNear(tx: number, ty: number, maxDist = 1.65): FishingSpotRecord | null {
    let best: FishingSpotRecord | null = null;
    let bestD = Infinity;
    for (const s of this.spots) {
      if (!s.active) continue;
      const d = Math.hypot(s.tx - tx, s.ty - ty);
      if (d <= maxDist && d < bestD) {
        bestD = d;
        best = s;
      }
    }
    return best;
  }

  startCast(opts: StartCastOptions): { ok: boolean; reason?: string } {
    const sample = sampleProceduralWaterAt(opts.waterBodies, opts.bobberTx, opts.bobberTy, opts.seedHash);
    if (!sample.inWater || !sample.body) {
      return { ok: false, reason: 'Aim at Pond or Lake water to cast your Fishing Rod!' };
    }
    const spot = this.findActiveSpotNear(opts.bobberTx, opts.bobberTy, 1.75);
    const targetFish = rollFishSpecies(
      sample.body.kind,
      sample.depth,
      opts.onDock,
      opts.dockTier,
      opts.inBoat,
      Boolean(spot),
      opts.fishPower,
    );
    const meta = FISH_SPECIES[targetFish];
    const baseWait = meta.minWaitSec + Math.random() * (meta.maxWaitSec - meta.minWaitSec);
    const rodMult = opts.fishPower >= 2 ? 0.78 : 1.0;
    const dockMult = opts.onDock ? (opts.dockTier >= 2 ? 0.65 : 0.8) : 1.0;
    const rainMult = opts.isRaining ? 0.75 : 1.0;
    const spotMult = spot ? 0.65 : 1.0;
    const seasonMult = opts.season === 'winter' ? 1.35 : 1.0;
    const waitDuration = Math.max(0.9, baseWait * rodMult * dockMult * rainMult * spotMult * seasonMult);

    let bonusTreasure: ItemId | null = null;
    let bonusCoins = 0;
    if (spot && Math.random() < 0.12 + (opts.fishPower - 1) * 0.04) {
      const tr = Math.random();
      if (tr < 0.4) bonusCoins = 5 + Math.floor(Math.random() * 8);
      else if (tr < 0.75) bonusTreasure = 'iron_ore';
      else bonusTreasure = 'silver_ore';
    }

    this.session = {
      phase: 'casting',
      rodItemId: opts.rodItemId,
      fishPower: opts.fishPower,
      bobberTx: opts.bobberTx,
      bobberTy: opts.bobberTy,
      waterBodyId: sample.body.id,
      waterKind: sample.body.kind,
      depth: sample.depth,
      onDock: opts.onDock,
      dockTier: opts.dockTier,
      inBoat: opts.inBoat,
      spotId: spot?.id ?? null,
      timer: 0,
      waitDuration,
      biteWindow: meta.biteWindowSec + (opts.fishPower - 1) * 0.25,
      targetFish,
      fishPos: 0.5,
      fishVel: 0,
      fishTarget: 0.5,
      fishTargetTimer: 0.6,
      barPos: 0.45,
      barWidth: Math.min(0.46, 0.26 + (opts.fishPower - 1) * 0.08 + (opts.onDock ? 0.05 : 0)),
      progress: 0.28,
      bonusTreasure,
      bonusCoins,
    };
    return { ok: true };
  }

  cancelFishing(message?: string): string | null {
    if (!this.session) return null;
    this.session = null;
    return message ?? null;
  }

  /**
   * Handles a fresh Space/LMB/E press during an active fishing session.
   * Returns a toast message if state changed (hooked / pulled too early).
   */
  onReelInputPressed(): { hooked: boolean; earlyPull: boolean; message?: string } {
    const s = this.session;
    if (!s) return { hooked: false, earlyPull: false };
    if (s.phase === 'biting') {
      s.phase = 'reeling';
      s.timer = 0;
      s.progress = 0.28;
      s.barPos = 0.45;
      s.fishPos = 0.48;
      s.fishTarget = 0.25 + Math.random() * 0.55;
      s.fishTargetTimer = 0.55;
      return { hooked: true, earlyPull: false };
    }
    if (s.phase === 'waiting') {
      this.session = null;
      return {
        hooked: false,
        earlyPull: true,
        message: 'Pulled too early — wait for the ! bite!',
      };
    }
    return { hooked: false, earlyPull: false };
  }

  update(
    dt: number,
    ctx: {
      holdingReel: boolean;
      season: Season;
      isRaining: boolean;
      playerTx: number;
      playerTy: number;
      playerMoved: boolean;
    },
  ): FishingTickEvent {
    // 1. Update water fishing spots & boat bob phases
    for (const sp of this.spots) {
      sp.shimmerPhase += dt * 2.1;
      if (!sp.active) {
        sp.cooldown -= dt;
        if (sp.cooldown <= 0) {
          sp.cooldown = 0;
          sp.active = true;
        }
      }
    }
    for (const b of this.boats) {
      b.bobPhase += dt * 2.4;
    }

    // 2. Step active fishing session
    const s = this.session;
    if (!s) return { event: 'none' };

    const distToBobber = Math.hypot(s.bobberTx - ctx.playerTx, s.bobberTy - ctx.playerTy);
    if (distToBobber > MAX_FISHING_CAST_RANGE + 1.2 || (ctx.playerMoved && s.phase !== 'reeling')) {
      this.session = null;
      return { event: 'cancelled', message: 'Fishing line reeled in.' };
    }

    s.timer += dt;
    if (s.phase === 'casting') {
      if (s.timer >= 0.25) {
        s.phase = 'waiting';
        s.timer = 0;
      }
      return { event: 'none' };
    }

    if (s.phase === 'waiting') {
      if (s.timer >= s.waitDuration) {
        s.phase = 'biting';
        s.timer = 0;
        return { event: 'bite', fishId: s.targetFish, bobberTx: s.bobberTx, bobberTy: s.bobberTy };
      }
      return { event: 'none' };
    }

    if (s.phase === 'biting') {
      if (s.timer >= s.biteWindow) {
        this.session = null;
        return { event: 'missed', message: 'The fish slipped off the hook!' };
      }
      return { event: 'none' };
    }

    // phase === 'reeling'
    const meta = FISH_SPECIES[s.targetFish];
    const halfBar = s.barWidth * 0.5;
    s.barPos += (ctx.holdingReel ? 0.88 : -0.68) * dt;
    s.barPos = Math.max(halfBar, Math.min(1 - halfBar, s.barPos));

    s.fishTargetTimer -= dt;
    if (s.fishTargetTimer <= 0) {
      s.fishTarget = 0.08 + Math.random() * 0.84;
      s.fishTargetTimer = meta.minTargetInterval + Math.random() * (meta.maxTargetInterval - meta.minTargetInterval);
    }
    const diff = s.fishTarget - s.fishPos;
    const step = meta.fightSpeed * dt;
    if (Math.abs(diff) <= step) {
      s.fishPos = s.fishTarget;
      s.fishVel = 0;
    } else {
      s.fishVel = Math.sign(diff) * meta.fightSpeed;
      s.fishPos += s.fishVel * dt;
    }
    s.fishPos = Math.max(0.04, Math.min(0.96, s.fishPos));

    const inSweetSpot = Math.abs(s.fishPos - s.barPos) <= s.barWidth * 0.52;
    s.progress += (inSweetSpot ? 0.38 : -0.16) * dt;

    if (s.progress >= 1) {
      const fishId = s.targetFish;
      const bonusTreasure = s.bonusTreasure;
      const bonusCoins = s.bonusCoins;
      const bobberTx = s.bobberTx;
      const bobberTy = s.bobberTy;
      if (s.spotId) {
        const spot = this.spots.find((sp) => sp.id === s.spotId);
        if (spot) {
          spot.active = false;
          spot.cooldown = FISHING_SPOT_RESPAWN_SEC;
        }
      }
      this.totalCaught++;
      this.caughtBySpecies[fishId] = (this.caughtBySpecies[fishId] ?? 0) + 1;
      this.session = null;
      return {
        event: 'caught',
        fishId,
        xpReward: meta.xpReward,
        bonusTreasure,
        bonusCoins,
        bobberTx,
        bobberTy,
      };
    }

    if (s.progress <= 0) {
      this.session = null;
      return { event: 'escaped', message: `The ${meta.name} broke free!` };
    }

    return { event: 'none' };
  }

  // ---- Boat Management ----

  launchBoat(tx: number, ty: number, waterBodyId: string, facing: FacingDir = 'SE'): BoatRecord {
    const id = `boat-${this.nextBoatCounter}`;
    const name = `Highland Rowboat #${this.nextBoatCounter}`;
    this.nextBoatCounter++;
    const boat: BoatRecord = {
      id,
      name,
      waterBodyId,
      tx,
      ty,
      facing,
      bobPhase: Math.random() * Math.PI * 2,
    };
    this.boats.push(boat);
    return boat;
  }

  findNearbyBoat(tx: number, ty: number, maxDist = 2.9): BoatRecord | null {
    let best: BoatRecord | null = null;
    let bestD = Infinity;
    for (const b of this.boats) {
      if (b.id === this.boardedBoatId) continue;
      const d = Math.hypot(b.tx - tx, b.ty - ty);
      if (d <= maxDist && d < bestD) {
        bestD = d;
        best = b;
      }
    }
    return best;
  }

  boardBoat(boatId: string): BoatRecord | null {
    const b = this.boats.find((item) => item.id === boatId);
    if (!b) return null;
    this.boardedBoatId = b.id;
    return b;
  }

  getBoardedBoat(): BoatRecord | null {
    if (!this.boardedBoatId) return null;
    return this.boats.find((b) => b.id === this.boardedBoatId) ?? null;
  }

  syncBoardedBoat(tx: number, ty: number, facing: FacingDir): void {
    const b = this.getBoardedBoat();
    if (!b) return;
    b.tx = tx;
    b.ty = ty;
    b.facing = facing;
  }

  disembarkBoat(): BoatRecord | null {
    const b = this.getBoardedBoat();
    this.boardedBoatId = null;
    return b;
  }

  packBoat(boatId: string): BoatRecord | null {
    if (boatId === this.boardedBoatId) return null;
    const idx = this.boats.findIndex((b) => b.id === boatId);
    if (idx < 0) return null;
    const [removed] = this.boats.splice(idx, 1);
    return removed;
  }

  spawnDebugBoat(
    waterBodies: readonly WaterBodySpec[],
    seedHash: number,
    nearTx: number,
    nearTy: number,
  ): BoatRecord | null {
    // Pick nearest water body center, then spiral outward for a safe shallow edge tile inside water
    let bestBody: WaterBodySpec | null = null;
    let bestDist = Infinity;
    for (const wb of waterBodies) {
      const d = Math.hypot(wb.centerTx - nearTx, wb.centerTy - nearTy);
      if (d < bestDist) {
        bestDist = d;
        bestBody = wb;
      }
    }
    if (!bestBody) return null;
    const dirX = nearTx - bestBody.centerTx;
    const dirY = nearTy - bestBody.centerTy;
    const len = Math.hypot(dirX, dirY) || 1;
    const nx = dirX / len;
    const ny = dirY / len;
    for (let step = 0.85; step >= 0; step -= 0.08) {
      const tx = bestBody.centerTx + nx * bestBody.boundRadius * step;
      const ty = bestBody.centerTy + ny * bestBody.boundRadius * step;
      const sample = sampleProceduralWaterAt(waterBodies, tx, ty, seedHash);
      if (sample.inWater && sample.body) {
        return this.launchBoat(tx, ty, sample.body.id, 'SE');
      }
    }
    return this.launchBoat(bestBody.centerTx, bestBody.centerTy, bestBody.id, 'SE');
  }

  serialize(): FishingSaveState {
    return {
      boats: this.boats.map((b) => ({ ...b })),
      boardedBoatId: this.boardedBoatId,
      totalCaught: this.totalCaught,
      caughtBySpecies: { ...this.caughtBySpecies },
      nextBoatCounter: this.nextBoatCounter,
    };
  }

  deserialize(state?: FishingSaveState): void {
    this.session = null;
    if (!state) {
      this.boats = [];
      this.boardedBoatId = null;
      this.totalCaught = 0;
      this.caughtBySpecies = {};
      this.nextBoatCounter = 1;
      return;
    }
    this.boats = Array.isArray(state.boats) ? state.boats.map((b) => ({ ...b })) : [];
    this.boardedBoatId =
      typeof state.boardedBoatId === 'string' && this.boats.some((b) => b.id === state.boardedBoatId)
        ? state.boardedBoatId
        : null;
    this.totalCaught = typeof state.totalCaught === 'number' ? Math.max(0, Math.floor(state.totalCaught)) : 0;
    this.caughtBySpecies = state.caughtBySpecies ? { ...state.caughtBySpecies } : {};
    this.nextBoatCounter =
      typeof state.nextBoatCounter === 'number' ? Math.max(1, Math.floor(state.nextBoatCounter)) : this.boats.length + 1;
  }
}
