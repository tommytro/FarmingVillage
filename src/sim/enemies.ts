import type { FacingDir } from '../art/playerSprites';
import type { ItemId } from './items';
import type { EnemySaveState } from './saveSchema';

/**
 * Pure TypeScript Wild Enemy & Bandit Scout AI Simulation (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Design Rules:
 * - Central starter camp clearing stays SAFE & chill (enemies leash back if player retreats to camp).
 * - Outer woodland trails & forest rim feature Wild Forest Boars, Highland Wolves, and an NE Bandit Scout Camp!
 * - Clear telegraphed windups (`windup` state -> `windupProgress 0..1`) reward skillful:
 *     - `Spacebar` Dodge Dash (i-frames)
 *     - `RMB` Parry (negates damage, staggers attacker for 1.35s, primes 1.75x CRIT counter-strike!)
 */

export type EnemyKind = 'wild_boar' | 'highland_wolf' | 'bandit_scout';

export type EnemyAiState = 'patrol' | 'chase' | 'windup' | 'lunge' | 'staggered' | 'returning' | 'dead';

export interface EnemyDef {
  readonly kind: EnemyKind;
  readonly name: string;
  readonly maxHp: number;
  readonly damage: number;
  readonly xpReward: number;
  readonly patrolSpeed: number;
  readonly chaseSpeed: number;
  readonly aggroRange: number;
  readonly attackRange: number;
  readonly windupSec: number;
  readonly attackCooldownSec: number;
  readonly leashRange: number;
  readonly respawnSec: number;
  readonly colliderRx: number;
  readonly colliderRy: number;
  readonly drops: ReadonlyArray<{ readonly itemId: ItemId; readonly count: number }>;
}

export const ENEMY_DEFS: Record<EnemyKind, EnemyDef> = {
  wild_boar: {
    kind: 'wild_boar',
    name: 'Wild Forest Boar',
    maxHp: 34,
    damage: 10,
    xpReward: 22,
    patrolSpeed: 1.55,
    chaseSpeed: 2.75,
    aggroRange: 5.2,
    attackRange: 1.65,
    windupSec: 0.58,
    attackCooldownSec: 1.35,
    leashRange: 8.5,
    respawnSec: 95,
    colliderRx: 14,
    colliderRy: 7,
    drops: [
      { itemId: 'raw_meat', count: 2 },
      { itemId: 'wild_hide', count: 1 },
    ],
  },
  highland_wolf: {
    kind: 'highland_wolf',
    name: 'Highland Wolf',
    maxHp: 26,
    damage: 8,
    xpReward: 18,
    patrolSpeed: 1.9,
    chaseSpeed: 3.35,
    aggroRange: 5.8,
    attackRange: 1.55,
    windupSec: 0.45,
    attackCooldownSec: 1.15,
    leashRange: 9.0,
    respawnSec: 90,
    colliderRx: 12,
    colliderRy: 6,
    drops: [
      { itemId: 'wild_hide', count: 2 },
      { itemId: 'raw_meat', count: 1 },
    ],
  },
  bandit_scout: {
    kind: 'bandit_scout',
    name: 'Bandit Scout',
    maxHp: 42,
    damage: 13,
    xpReward: 35,
    patrolSpeed: 1.7,
    chaseSpeed: 2.95,
    aggroRange: 6.4,
    attackRange: 1.75,
    windupSec: 0.5,
    attackCooldownSec: 1.25,
    leashRange: 9.5,
    respawnSec: 120,
    colliderRx: 10,
    colliderRy: 5,
    drops: [
      { itemId: 'iron_ore', count: 2 },
      { itemId: 'wild_berries', count: 2 },
    ],
  },
};

export interface EnemyInstance {
  readonly id: string;
  readonly kind: EnemyKind;
  readonly homeTx: number;
  readonly homeTy: number;
  tx: number;
  ty: number;
  facing: FacingDir;
  hp: number;
  maxHp: number;
  state: EnemyAiState;
  stateTimer: number;
  windupDuration: number;
  attackCooldown: number;
  hitFlashTimer: number;
  respawnTimer: number;
  patrolTargetTx: number;
  patrolTargetTy: number;
  lungeDirX: number;
  lungeDirY: number;
  lungeDidHit: boolean;
  knockVx: number;
  knockVy: number;
  walkPhase: number;
}

export interface EnemyStrikeEvent {
  enemy: EnemyInstance;
  damage: number;
}

export interface EnemyDamageOutcome {
  enemy: EnemyInstance;
  damageDealt: number;
  wasCrit: boolean;
  killed: boolean;
  xpReward: number;
  drops: ReadonlyArray<{ readonly itemId: ItemId; readonly count: number }>;
}

/** Safe sanctuary radius around the central Forest Camp clearing where wild enemies never intrude */
const CAMP_SAFE_CENTER_TX = 27.5;
const CAMP_SAFE_CENTER_TY = 27.5;
const CAMP_SAFE_RADIUS_TILES = 7.4;

const INITIAL_ENEMY_SPAWNS: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }> = [
  // Outer SW & NW mossy woodland rim: Wild Forest Boars
  { id: 'boar-sw', kind: 'wild_boar', tx: 19.2, ty: 35.6 },
  { id: 'boar-nw', kind: 'wild_boar', tx: 19.4, ty: 20.6 },
  // Outer SE & South forest rim: Highland Wolves
  { id: 'wolf-se', kind: 'highland_wolf', tx: 39.0, ty: 35.8 },
  { id: 'wolf-south', kind: 'highland_wolf', tx: 28.0, ty: 38.6 },
  // NE Woodland Trail Bandit Scout Camp (guarding the bandit campfire & loot!)
  { id: 'bandit-ne-1', kind: 'bandit_scout', tx: 35.6, ty: 19.6 },
  { id: 'bandit-ne-2', kind: 'bandit_scout', tx: 38.0, ty: 18.4 },
];

function facingFromDelta(dtx: number, dty: number, fallback: FacingDir): FacingDir {
  // Screen dx = (dtx - dty), screen dy = (dtx + dty)
  const sx = dtx - dty;
  const sy = dtx + dty;
  if (Math.abs(sx) < 0.02 && Math.abs(sy) < 0.02) return fallback;
  if (sy >= 0) return sx >= 0 ? 'SE' : 'SW';
  return sx >= 0 ? 'NE' : 'NW';
}

export class EnemyManager {
  readonly enemies: EnemyInstance[] = [];

  constructor() {
    this.resetToInitialSpawns();
  }

  resetToInitialSpawns(): void {
    this.enemies.length = 0;
    for (const sp of INITIAL_ENEMY_SPAWNS) {
      const def = ENEMY_DEFS[sp.kind];
      this.enemies.push({
        id: sp.id,
        kind: sp.kind,
        homeTx: sp.tx,
        homeTy: sp.ty,
        tx: sp.tx,
        ty: sp.ty,
        facing: 'SW',
        hp: def.maxHp,
        maxHp: def.maxHp,
        state: 'patrol',
        stateTimer: 1.5,
        windupDuration: def.windupSec,
        attackCooldown: 0,
        hitFlashTimer: 0,
        respawnTimer: 0,
        patrolTargetTx: sp.tx,
        patrolTargetTy: sp.ty,
        lungeDirX: 0,
        lungeDirY: 1,
        lungeDidHit: false,
        knockVx: 0,
        knockVy: 0,
        walkPhase: 0,
      });
    }
  }

  /**
   * Advances all enemy AI, telegraphed windups, knockback, stagger, and respawn timers.
   * Returns any enemy strikes connecting with the player on this frame so `main.ts` can resolve Parry / Dodge / Damage!
   */
  update(
    dt: number,
    playerTx: number,
    playerTy: number,
    playerAlive: boolean,
    resolveMove: (tx: number, ty: number) => { tx: number; ty: number },
  ): EnemyStrikeEvent[] {
    const strikes: EnemyStrikeEvent[] = [];
    const playerInCampSanctuary =
      Math.hypot(playerTx - CAMP_SAFE_CENTER_TX, playerTy - CAMP_SAFE_CENTER_TY) < CAMP_SAFE_RADIUS_TILES;

    for (const e of this.enemies) {
      const def = ENEMY_DEFS[e.kind];
      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      if (e.state === 'dead') {
        e.respawnTimer -= dt;
        const distHomePlayer = Math.hypot(playerTx - e.homeTx, playerTy - e.homeTy);
        if (e.respawnTimer <= 0 && distHomePlayer > 9.5) {
          e.tx = e.homeTx;
          e.ty = e.homeTy;
          e.hp = def.maxHp;
          e.maxHp = def.maxHp;
          e.state = 'patrol';
          e.stateTimer = 1.5;
          e.knockVx = 0;
          e.knockVy = 0;
        }
        continue;
      }

      // Smooth knockback physics
      if (Math.abs(e.knockVx) > 0.05 || Math.abs(e.knockVy) > 0.05) {
        const res = resolveMove(e.tx + e.knockVx * dt, e.ty + e.knockVy * dt);
        e.tx = res.tx;
        e.ty = res.ty;
        const drag = Math.exp(-10 * dt);
        e.knockVx *= drag;
        e.knockVy *= drag;
      }

      if (e.state === 'staggered') {
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          e.state = 'chase';
          e.attackCooldown = 0.45;
        }
        continue;
      }

      const dpx = playerTx - e.tx;
      const dpy = playerTy - e.ty;
      const distPlayer = Math.hypot(dpx, dpy);
      const distHome = Math.hypot(e.tx - e.homeTx, e.ty - e.homeTy);

      if (e.state === 'windup') {
        e.facing = facingFromDelta(dpx, dpy, e.facing);
        e.stateTimer -= dt;
        if (e.stateTimer <= 0) {
          const len = Math.max(0.01, distPlayer);
          e.lungeDirX = dpx / len;
          e.lungeDirY = dpy / len;
          e.lungeDidHit = false;
          e.state = 'lunge';
          e.stateTimer = 0.2;
        }
        continue;
      }

      if (e.state === 'lunge') {
        e.stateTimer -= dt;
        const stepSpeed = def.chaseSpeed * 2.15;
        const moved = resolveMove(e.tx + e.lungeDirX * stepSpeed * dt, e.ty + e.lungeDirY * stepSpeed * dt);
        e.tx = moved.tx;
        e.ty = moved.ty;
        e.walkPhase += dt * 12;

        const nowDist = Math.hypot(playerTx - e.tx, playerTy - e.ty);
        if (!e.lungeDidHit && playerAlive && nowDist <= def.attackRange * 0.92) {
          e.lungeDidHit = true;
          strikes.push({ enemy: e, damage: def.damage });
        }

        if (e.stateTimer <= 0) {
          e.attackCooldown = def.attackCooldownSec;
          e.state = 'chase';
        }
        continue;
      }

      if (e.state === 'returning') {
        const hx = e.homeTx - e.tx;
        const hy = e.homeTy - e.ty;
        const hDist = Math.hypot(hx, hy);
        if (hDist < 0.4) {
          e.state = 'patrol';
          e.stateTimer = 1.6;
          e.hp = e.maxHp;
        } else {
          e.facing = facingFromDelta(hx, hy, e.facing);
          const moved = resolveMove(
            e.tx + (hx / hDist) * def.chaseSpeed * 0.9 * dt,
            e.ty + (hy / hDist) * def.chaseSpeed * 0.9 * dt,
          );
          e.tx = moved.tx;
          e.ty = moved.ty;
          e.walkPhase += dt * 7;
        }
        continue;
      }

      if (e.state === 'chase') {
        if (!playerAlive || playerInCampSanctuary || distHome > def.leashRange || distPlayer > def.aggroRange * 1.9) {
          e.state = 'returning';
          continue;
        }
        e.facing = facingFromDelta(dpx, dpy, e.facing);
        if (distPlayer <= def.attackRange && e.attackCooldown <= 0) {
          e.state = 'windup';
          e.windupDuration = def.windupSec;
          e.stateTimer = def.windupSec;
          continue;
        }
        if (distPlayer > def.attackRange * 0.72) {
          const nx = dpx / Math.max(0.01, distPlayer);
          const ny = dpy / Math.max(0.01, distPlayer);
          // Prevent crossing into central camp clearing sanctuary
          const candTx = e.tx + nx * def.chaseSpeed * dt;
          const candTy = e.ty + ny * def.chaseSpeed * dt;
          if (Math.hypot(candTx - CAMP_SAFE_CENTER_TX, candTy - CAMP_SAFE_CENTER_TY) >= CAMP_SAFE_RADIUS_TILES) {
            const moved = resolveMove(candTx, candTy);
            e.tx = moved.tx;
            e.ty = moved.ty;
            e.walkPhase += dt * 9;
          }
        }
        continue;
      }

      // Default state: 'patrol'
      if (playerAlive && !playerInCampSanctuary && distPlayer <= def.aggroRange) {
        e.state = 'chase';
        continue;
      }

      e.stateTimer -= dt;
      const px = e.patrolTargetTx - e.tx;
      const py = e.patrolTargetTy - e.ty;
      const pDist = Math.hypot(px, py);
      if (pDist > 0.3) {
        e.facing = facingFromDelta(px, py, e.facing);
        const moved = resolveMove(
          e.tx + (px / pDist) * def.patrolSpeed * dt,
          e.ty + (py / pDist) * def.patrolSpeed * dt,
        );
        e.tx = moved.tx;
        e.ty = moved.ty;
        e.walkPhase += dt * 5;
      } else if (e.stateTimer <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.8 + Math.random() * 1.8;
        const candTx = e.homeTx + Math.cos(angle) * rad;
        const candTy = e.homeTy + Math.sin(angle) * rad;
        if (Math.hypot(candTx - CAMP_SAFE_CENTER_TX, candTy - CAMP_SAFE_CENTER_TY) >= CAMP_SAFE_RADIUS_TILES + 0.6) {
          e.patrolTargetTx = candTx;
          e.patrolTargetTy = candTy;
        }
        e.stateTimer = 2.2 + Math.random() * 2.4;
      }
    }

    return strikes;
  }

  /** Called when the player successfully Parries (`RMB`) an enemy's strike! Staggers & pushes attacker back! */
  applyParryStagger(enemy: EnemyInstance, playerTx: number, playerTy: number): void {
    const dx = enemy.tx - playerTx;
    const dy = enemy.ty - playerTy;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    enemy.state = 'staggered';
    enemy.stateTimer = 1.45;
    enemy.attackCooldown = 1.2;
    enemy.knockVx = (dx / len) * 6.5;
    enemy.knockVy = (dy / len) * 6.5;
    enemy.hitFlashTimer = 0.16;
  }

  /**
   * Resolves a directional player melee sword arc!
   * Hits all living enemies within a generous front arc (~2.15 tiles), dealing 1.75x CRIT damage to parried/staggered enemies!
   */
  applyPlayerSwordArc(
    playerTx: number,
    playerTy: number,
    facing: FacingDir,
    baseDamage: number,
  ): EnemyDamageOutcome[] {
    const dirMap: Record<FacingDir, { dx: number; dy: number }> = {
      SE: { dx: 1, dy: 0 },
      SW: { dx: 0, dy: 1 },
      NE: { dx: 0, dy: -1 },
      NW: { dx: -1, dy: 0 },
    };
    const f = dirMap[facing];
    const results: EnemyDamageOutcome[] = [];

    for (const e of this.enemies) {
      if (e.state === 'dead') continue;
      const dx = e.tx - playerTx;
      const dy = e.ty - playerTy;
      const dist = Math.hypot(dx, dy);
      if (dist > 2.35) continue;

      // Allow hitting enemies directly adjacent (<1.15) OR within a wide 140° forward swing cone
      const dot = (dx / Math.max(0.01, dist)) * f.dx + (dy / Math.max(0.01, dist)) * f.dy;
      if (dist > 1.15 && dot < -0.15) continue;

      const wasStaggered = e.state === 'staggered';
      const dmg = Math.max(1, Math.round(wasStaggered ? baseDamage * 1.75 : baseDamage));
      e.hp = Math.max(0, e.hp - dmg);
      e.hitFlashTimer = 0.2;

      const len = Math.max(0.01, dist);
      e.knockVx = (dx / len) * (wasStaggered ? 7.2 : 4.8);
      e.knockVy = (dy / len) * (wasStaggered ? 7.2 : 4.8);

      const def = ENEMY_DEFS[e.kind];
      let killed = false;
      if (e.hp <= 0) {
        killed = true;
        e.state = 'dead';
        e.respawnTimer = def.respawnSec;
      } else {
        // Taking a hit interrupts patrol/returning and aggros cleanly (doesn't cancel an active parry stagger unless hit)
        if (e.state === 'patrol' || e.state === 'returning') {
          e.state = 'chase';
        } else if (wasStaggered) {
          // Consumed the riposte crit stagger cleanly
          e.state = 'chase';
          e.attackCooldown = 0.65;
        }
      }

      results.push({
        enemy: e,
        damageDealt: dmg,
        wasCrit: wasStaggered,
        killed,
        xpReward: killed ? def.xpReward : 0,
        drops: killed ? def.drops : [],
      });
    }

    return results;
  }

  /** Direct damage helper used by Village Guard villagers defending camp alongside the player */
  applyDirectDamage(
    enemyId: string,
    damage: number,
    fromTx: number,
    fromTy: number,
  ): { hit: boolean; killed: boolean; damageDealt: number; drops: readonly { itemId: ItemId; count: number }[] } {
    const e = this.enemies.find((en) => en.id === enemyId && en.state !== 'dead');
    if (!e) return { hit: false, killed: false, damageDealt: 0, drops: [] };
    const dmg = Math.max(1, Math.round(damage));
    e.hp = Math.max(0, e.hp - dmg);
    e.hitFlashTimer = 0.2;
    const dx = e.tx - fromTx;
    const dy = e.ty - fromTy;
    const len = Math.max(0.01, Math.hypot(dx, dy));
    e.knockVx = (dx / len) * 4.2;
    e.knockVy = (dy / len) * 4.2;
    const def = ENEMY_DEFS[e.kind];
    let killed = false;
    if (e.hp <= 0) {
      killed = true;
      e.state = 'dead';
      e.respawnTimer = def.respawnSec;
    }
    return { hit: true, killed, damageDealt: dmg, drops: killed ? def.drops : [] };
  }

  serialize(): EnemySaveState[] {
    return this.enemies.map((e) => ({
      id: e.id,
      kind: e.kind,
      tx: e.tx,
      ty: e.ty,
      hp: e.hp,
      dead: e.state === 'dead',
      respawnTimer: e.respawnTimer,
    }));
  }

  deserialize(saved?: EnemySaveState[]): void {
    this.resetToInitialSpawns();
    if (!saved || saved.length === 0) return;
    for (const s of saved) {
      const target = this.enemies.find((e) => e.id === s.id);
      if (!target) continue;
      const def = ENEMY_DEFS[target.kind];
      target.tx = s.tx;
      target.ty = s.ty;
      target.hp = Math.max(0, Math.min(def.maxHp, Math.round(s.hp)));
      target.respawnTimer = Math.max(0, s.respawnTimer);
      target.state = s.dead || target.hp <= 0 ? 'dead' : 'patrol';
      target.stateTimer = 1.2;
    }
  }
}
