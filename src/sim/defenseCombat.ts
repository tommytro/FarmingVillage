import { BUILDING_DEFS, getOrientedFootprint, type BuildingManager } from './buildings';
import { ENEMY_DEFS, type EnemyInstance, type EnemyManager } from './enemies';
import type { ItemId } from './items';
import type { VillagerManager } from './villagers';

/**
 * Pure TypeScript Active Fortification Combat Simulation (`src/sim/`).
 * Handles Watchtower auto-arrows, Heavy Ballista siege bolts, Guard/Soldier manning bonuses,
 * and walkable Iron Spike Traps with structural wear & Hammer repair.
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 */

export interface FriendlyProjectile {
  readonly id: number;
  readonly sourceBuildingId: string;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  damage: number;
  lifeSec: number;
  readonly isBolt: boolean;
}

export interface DefenseCombatEvent {
  type: 'tower_hit' | 'trap_hit' | 'defense_kill';
  tx: number;
  ty: number;
  damage: number;
  buildingId: string;
  enemyName: string;
  xpReward: number;
  drops: readonly { itemId: ItemId; count: number }[];
  trapBreached?: boolean;
}

function getBuildingCenter(inst: ReturnType<BuildingManager['getAll']>[number], buildings: BuildingManager): { tx: number; ty: number } {
  const def = BUILDING_DEFS[inst.defId];
  const tier = buildings.getCurrentTierDef(inst);
  const fp = getOrientedFootprint(inst.defId, tier, inst.facing);
  return {
    tx: def.placeableOnGrid ? inst.tx + fp.w / 2 : inst.tx,
    ty: def.placeableOnGrid ? inst.ty + fp.h / 2 : inst.ty,
  };
}

export class DefenseCombatSystem {
  readonly projectiles: FriendlyProjectile[] = [];
  readonly lastBallistaFiredIds: string[] = [];
  private readonly towerCooldowns = new Map<string, number>();
  private readonly trapPairCooldowns = new Map<string, number>();
  private nextProjectileId = 1;

  clear(): void {
    this.projectiles.length = 0;
    this.towerCooldowns.clear();
    this.trapPairCooldowns.clear();
  }

  /** Returns whether a standing watchtower/ballista is currently manned by a nearby Guard or Soldier */
  isBuildingManned(
    tx: number,
    ty: number,
    villagers: VillagerManager,
    preferredDuty?: 'guard' | 'soldier',
  ): { manned: boolean; dutyMatch: boolean } {
    let anyManned = false;
    let dutyMatch = false;
    for (const v of villagers.villagers) {
      if (v.status !== 'resident' || v.inCaveId) continue;
      if (v.duty !== 'guard' && v.duty !== 'soldier') continue;
      if (Math.hypot(v.tx - tx, v.ty - ty) <= 3.0) {
        anyManned = true;
        if (!preferredDuty || v.duty === preferredDuty) dutyMatch = true;
      }
    }
    return { manned: anyManned, dutyMatch };
  }

  update(
    dt: number,
    buildings: BuildingManager,
    villagers: VillagerManager,
    enemies: EnemyManager,
    resolveMove: (tx: number, ty: number) => { tx: number; ty: number },
    damageMult = 1.0,
  ): DefenseCombatEvent[] {
    const events: DefenseCombatEvent[] = [];
    this.lastBallistaFiredIds.length = 0;

    // Tick per-pair trap cooldowns
    for (const [k, cd] of this.trapPairCooldowns) {
      const next = cd - dt;
      if (next <= 0) this.trapPairCooldowns.delete(k);
      else this.trapPairCooldowns.set(k, next);
    }

    // 1. Watchtowers, Heavy Ballistas & Iron Spike Traps
    for (const inst of buildings.getAll()) {
      if (inst.tier < 1 || inst.state === 'building' || inst.state === 'supplying') continue;
      if (buildings.getBuildingHp(inst) <= 0) continue;

      if (inst.defId === 'watchtower' || inst.defId === 'ballista_tower') {
        const curCd = Math.max(0, (this.towerCooldowns.get(inst.id) ?? 0) - dt);
        this.towerCooldowns.set(inst.id, curCd);
        if (curCd > 0) continue;

        const center = getBuildingCenter(inst, buildings);
        const isBallista = inst.defId === 'ballista_tower';
        const range = isBallista ? 13.5 : 10.5;
        const target = this.pickTarget(enemies, center.tx, center.ty, range, isBallista);
        if (!target) continue;

        const manned = this.isBuildingManned(center.tx, center.ty, villagers, isBallista ? 'soldier' : 'guard');
        const cooldown = isBallista
          ? manned.manned
            ? manned.dutyMatch
              ? 2.0
              : 2.35
            : 2.9
          : manned.manned
            ? manned.dutyMatch
              ? 1.08
              : 1.32
            : 1.75;
        const baseDamage = isBallista
          ? manned.manned
            ? 38
            : 32
          : manned.manned
            ? 18
            : 12;
        const damage = Math.max(1, Math.round(baseDamage * Math.max(0.5, damageMult)));
        const speed = isBallista ? 14.5 : 12.5;

        const dx = target.tx - center.tx;
        const dy = target.ty - center.ty;
        const len = Math.max(0.01, Math.hypot(dx, dy));

        this.projectiles.push({
          id: this.nextProjectileId++,
          sourceBuildingId: inst.id,
          tx: center.tx,
          ty: center.ty,
          vx: (dx / len) * speed,
          vy: (dy / len) * speed,
          damage,
          lifeSec: 1.5,
          isBolt: isBallista,
        });
        if (isBallista) this.lastBallistaFiredIds.push(inst.id);
        this.towerCooldowns.set(inst.id, cooldown);
      } else if (inst.defId === 'spike_trap') {
        const center = getBuildingCenter(inst, buildings);
        for (const e of enemies.enemies) {
          if (e.state === 'dead') continue;
          const dist = Math.hypot(e.tx - center.tx, e.ty - center.ty);
          if (dist > 0.98) continue;
          const pairKey = `${inst.id}::${e.id}`;
          if (this.trapPairCooldowns.has(pairKey)) continue;

          this.trapPairCooldowns.set(pairKey, 1.6);
          const def = ENEMY_DEFS[e.kind];
          const res = enemies.applyDirectDamage(e.id, 16, center.tx, center.ty);
          if (res.hit) {
            // Brief knockback/stagger feel on impaled foes
            const wear = buildings.applyBuildingDamage(inst.id, 10);
            events.push({
              type: res.killed ? 'defense_kill' : 'trap_hit',
              tx: e.tx,
              ty: e.ty,
              damage: res.damageDealt,
              buildingId: inst.id,
              enemyName: def.name,
              xpReward: res.killed ? Math.max(5, Math.round(def.xpReward * 0.5)) : 0,
              drops: res.drops,
              trapBreached: wear.applied > 0,
            });
            if (wear.breached) break;
          }
        }
      }
    }

    // 2. Step friendly arrows & ballista bolts
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.lifeSec -= dt;
      if (p.lifeSec <= 0) {
        this.projectiles.splice(i, 1);
        continue;
      }
      const nextTx = p.tx + p.vx * dt;
      const nextTy = p.ty + p.vy * dt;
      const moved = resolveMove(nextTx, nextTy);
      if (Math.hypot(moved.tx - nextTx, moved.ty - nextTy) > 0.14) {
        this.projectiles.splice(i, 1);
        continue;
      }
      p.tx = moved.tx;
      p.ty = moved.ty;

      let hitEnemy: EnemyInstance | null = null;
      for (const e of enemies.enemies) {
        if (e.state === 'dead') continue;
        if (Math.hypot(e.tx - p.tx, e.ty - p.ty) <= 0.92) {
          hitEnemy = e;
          break;
        }
      }
      if (hitEnemy) {
        const def = ENEMY_DEFS[hitEnemy.kind];
        const res = enemies.applyDirectDamage(hitEnemy.id, p.damage, p.tx, p.ty);
        if (res.hit) {
          events.push({
            type: res.killed ? 'defense_kill' : 'tower_hit',
            tx: hitEnemy.tx,
            ty: hitEnemy.ty,
            damage: res.damageDealt,
            buildingId: p.sourceBuildingId,
            enemyName: def.name,
            xpReward: res.killed ? Math.max(5, Math.round(def.xpReward * 0.5)) : 0,
            drops: res.drops,
          });
        }
        this.projectiles.splice(i, 1);
      }
    }

    return events;
  }

  private pickTarget(
    enemies: EnemyManager,
    tx: number,
    ty: number,
    range: number,
    prioritizeArmored: boolean,
  ): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestScore = Infinity;
    for (const e of enemies.enemies) {
      if (e.state === 'dead') continue;
      const dist = Math.hypot(e.tx - tx, e.ty - ty);
      if (dist > range) continue;
      let score = dist;
      if (e.isRaider) score -= 5;
      if (prioritizeArmored) {
        if (e.kind === 'bandit_king') score -= 8;
        else if (e.kind === 'bandit_knight') score -= 6;
      }
      if (score < bestScore) {
        bestScore = score;
        best = e;
      }
    }
    return best;
  }
}
