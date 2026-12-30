import type { FacingDir } from '../art/playerSprites';
import type { ItemStack } from './inventory';
import type { ItemId } from './items';
import type { EnemySaveState } from './saveSchema';
import { isBanditLootChestId, type StorageManager } from './storage';
import type { CityId } from './worldgen/types';

export interface ActiveBanditCampInfo {
  chestId: string;
  label: string;
  tx: number;
  ty: number;
  defendersAlive: number;
}

export interface StolenLootDeliveredEvent {
  kind: 'bandit_camp' | 'rival_city';
  chestId?: string;
  chestLabel?: string;
  rivalCityId?: CityId;
  items: ItemStack[];
}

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

export type EnemyKind =
  | 'wild_boar'
  | 'highland_wolf'
  | 'bandit_scout'
  | 'bandit_swordsman'
  | 'bandit_archer'
  | 'bandit_knight'
  | 'bandit_crossbowman'
  | 'bandit_king'
  | 'dread_warlord'
  | 'cave_broodmother'
  | 'goblin_warchief'
  | 'crystal_golem'
  | 'briar_captain'
  | 'frostpeak_champion'
  | 'cave_slime'
  | 'cave_goblin'
  | 'cave_spider';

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
  /** True for ranged bowmen firing physical dodgeable/parryable arrows */
  readonly isRanged?: boolean;
  /** True for larger boss encounters (Bandit King) */
  readonly isBoss?: boolean;
  readonly drops: ReadonlyArray<{ readonly itemId: ItemId; readonly count: number }>;
}

export interface EnemyProjectile {
  readonly id: number;
  readonly ownerId: string;
  tx: number;
  ty: number;
  vx: number;
  vy: number;
  damage: number;
  lifeSec: number;
  readonly isBolt?: boolean;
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
  bandit_swordsman: {
    kind: 'bandit_swordsman',
    name: 'Bandit Swordsman',
    maxHp: 54,
    damage: 14,
    xpReward: 42,
    patrolSpeed: 1.6,
    chaseSpeed: 2.9,
    aggroRange: 7.5,
    attackRange: 1.85,
    windupSec: 0.52,
    attackCooldownSec: 1.25,
    leashRange: 11.5,
    respawnSec: 180,
    colliderRx: 10,
    colliderRy: 5,
    drops: [
      { itemId: 'iron_ore', count: 2 },
      { itemId: 'raw_meat', count: 1 },
    ],
  },
  bandit_archer: {
    kind: 'bandit_archer',
    name: 'Bandit Archer',
    maxHp: 38,
    damage: 11,
    xpReward: 40,
    patrolSpeed: 1.5,
    chaseSpeed: 2.55,
    aggroRange: 9.5,
    attackRange: 7.4,
    windupSec: 0.68,
    attackCooldownSec: 1.85,
    leashRange: 12.0,
    respawnSec: 180,
    colliderRx: 10,
    colliderRy: 5,
    isRanged: true,
    drops: [
      { itemId: 'timber_log', count: 2 },
      { itemId: 'wild_berries', count: 2 },
    ],
  },
  bandit_knight: {
    kind: 'bandit_knight',
    name: 'Bandit Heavy Knight',
    maxHp: 96,
    damage: 19,
    xpReward: 78,
    patrolSpeed: 1.3,
    chaseSpeed: 2.35,
    aggroRange: 8.0,
    attackRange: 2.15,
    windupSec: 0.64,
    attackCooldownSec: 1.5,
    leashRange: 12.5,
    respawnSec: 240,
    colliderRx: 12.5,
    colliderRy: 6.2,
    drops: [
      { itemId: 'iron_ingot', count: 2 },
      { itemId: 'iron_ore', count: 3 },
      { itemId: 'roasted_meat', count: 1 },
    ],
  },
  bandit_crossbowman: {
    kind: 'bandit_crossbowman',
    name: 'Bandit Crossbowman',
    maxHp: 58,
    damage: 16,
    xpReward: 64,
    patrolSpeed: 1.45,
    chaseSpeed: 2.45,
    aggroRange: 10.5,
    attackRange: 8.4,
    windupSec: 0.72,
    attackCooldownSec: 2.0,
    leashRange: 13.0,
    respawnSec: 210,
    colliderRx: 10,
    colliderRy: 5,
    isRanged: true,
    drops: [
      { itemId: 'iron_ore', count: 2 },
      { itemId: 'timber_log', count: 2 },
      { itemId: 'berry_tart', count: 1 },
    ],
  },
  bandit_king: {
    kind: 'bandit_king',
    name: 'Bandit King',
    maxHp: 180,
    damage: 22,
    xpReward: 160,
    patrolSpeed: 1.25,
    chaseSpeed: 2.45,
    aggroRange: 8.2,
    attackRange: 2.35,
    windupSec: 0.68,
    attackCooldownSec: 1.55,
    leashRange: 10.5,
    respawnSec: 360,
    colliderRx: 14,
    colliderRy: 7,
    isBoss: true,
    drops: [
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'wild_hide', count: 3 },
      { itemId: 'roasted_meat', count: 2 },
    ],
  },
  dread_warlord: {
    kind: 'dread_warlord',
    name: 'Ironfang Warlord',
    maxHp: 260,
    damage: 26,
    xpReward: 320,
    patrolSpeed: 1.15,
    chaseSpeed: 2.55,
    aggroRange: 9.0,
    attackRange: 2.5,
    windupSec: 0.68,
    attackCooldownSec: 1.5,
    leashRange: 12.5,
    respawnSec: 420,
    colliderRx: 15,
    colliderRy: 7.5,
    isBoss: true,
    drops: [
      { itemId: 'highland_crystal', count: 2 },
      { itemId: 'gold_ingot', count: 2 },
      { itemId: 'wild_honey', count: 2 },
    ],
  },
  cave_broodmother: {
    kind: 'cave_broodmother',
    name: 'Broodmother Spider',
    maxHp: 175,
    damage: 19,
    xpReward: 190,
    patrolSpeed: 1.45,
    chaseSpeed: 2.8,
    aggroRange: 8.5,
    attackRange: 2.1,
    windupSec: 0.58,
    attackCooldownSec: 1.35,
    leashRange: 12.0,
    respawnSec: 420,
    colliderRx: 15,
    colliderRy: 7.5,
    isBoss: true,
    drops: [
      { itemId: 'spider_silk', count: 4 },
      { itemId: 'slime_gel', count: 2 },
      { itemId: 'silver_ore', count: 3 },
    ],
  },
  goblin_warchief: {
    kind: 'goblin_warchief',
    name: 'Goblin Warchief',
    maxHp: 220,
    damage: 22,
    xpReward: 240,
    patrolSpeed: 1.35,
    chaseSpeed: 2.65,
    aggroRange: 8.8,
    attackRange: 2.25,
    windupSec: 0.62,
    attackCooldownSec: 1.4,
    leashRange: 12.0,
    respawnSec: 420,
    colliderRx: 14,
    colliderRy: 7,
    isBoss: true,
    drops: [
      { itemId: 'gold_ore', count: 4 },
      { itemId: 'iron_ingot', count: 3 },
      { itemId: 'roasted_meat', count: 2 },
    ],
  },
  crystal_golem: {
    kind: 'crystal_golem',
    name: 'Crystal Golem',
    maxHp: 300,
    damage: 27,
    xpReward: 350,
    patrolSpeed: 0.95,
    chaseSpeed: 2.05,
    aggroRange: 9.0,
    attackRange: 2.55,
    windupSec: 0.78,
    attackCooldownSec: 1.75,
    leashRange: 13.0,
    respawnSec: 480,
    colliderRx: 16,
    colliderRy: 8,
    isBoss: true,
    drops: [
      { itemId: 'highland_crystal', count: 4 },
      { itemId: 'gold_ingot', count: 2 },
      { itemId: 'silver_ingot', count: 3 },
    ],
  },
  briar_captain: {
    kind: 'briar_captain',
    name: 'Briar Captain',
    maxHp: 210,
    damage: 20,
    xpReward: 250,
    patrolSpeed: 1.45,
    chaseSpeed: 2.6,
    aggroRange: 10.5,
    attackRange: 8.6,
    windupSec: 0.66,
    attackCooldownSec: 1.75,
    leashRange: 13.0,
    respawnSec: 420,
    colliderRx: 12,
    colliderRy: 6,
    isRanged: true,
    isBoss: true,
    drops: [
      { itemId: 'silver_ingot', count: 2 },
      { itemId: 'wild_hide', count: 4 },
      { itemId: 'highland_apple', count: 3 },
    ],
  },
  frostpeak_champion: {
    kind: 'frostpeak_champion',
    name: 'Frostpeak Champion',
    maxHp: 285,
    damage: 28,
    xpReward: 340,
    patrolSpeed: 1.2,
    chaseSpeed: 2.45,
    aggroRange: 9.2,
    attackRange: 2.5,
    windupSec: 0.7,
    attackCooldownSec: 1.55,
    leashRange: 12.5,
    respawnSec: 480,
    colliderRx: 15,
    colliderRy: 7.5,
    isBoss: true,
    drops: [
      { itemId: 'gold_ingot', count: 3 },
      { itemId: 'iron_ingot', count: 4 },
      { itemId: 'winter_frostroot', count: 3 },
    ],
  },
  cave_slime: {
    kind: 'cave_slime',
    name: 'Cave Slime',
    maxHp: 38,
    damage: 9,
    xpReward: 24,
    patrolSpeed: 1.1,
    chaseSpeed: 2.15,
    aggroRange: 5.5,
    attackRange: 1.55,
    windupSec: 0.56,
    attackCooldownSec: 1.35,
    leashRange: 10.5,
    respawnSec: 110,
    colliderRx: 12,
    colliderRy: 6,
    drops: [{ itemId: 'slime_gel', count: 2 }],
  },
  cave_goblin: {
    kind: 'cave_goblin',
    name: 'Cave Goblin',
    maxHp: 48,
    damage: 13,
    xpReward: 34,
    patrolSpeed: 1.75,
    chaseSpeed: 3.45,
    aggroRange: 6.4,
    attackRange: 1.7,
    windupSec: 0.42,
    attackCooldownSec: 1.05,
    leashRange: 12.0,
    respawnSec: 120,
    colliderRx: 11,
    colliderRy: 5.5,
    drops: [
      { itemId: 'silver_ore', count: 1 },
      { itemId: 'wild_hide', count: 1 },
    ],
  },
  cave_spider: {
    kind: 'cave_spider',
    name: 'Cavern Spider',
    maxHp: 44,
    damage: 15,
    xpReward: 38,
    patrolSpeed: 2.0,
    chaseSpeed: 3.85,
    aggroRange: 6.8,
    attackRange: 1.65,
    windupSec: 0.4,
    attackCooldownSec: 1.0,
    leashRange: 12.5,
    respawnSec: 120,
    colliderRx: 13,
    colliderRy: 6.5,
    drops: [
      { itemId: 'spider_silk', count: 2 },
      { itemId: 'raw_meat', count: 1 },
    ],
  },
};

export interface EnemyInstance {
  readonly id: string;
  readonly kind: EnemyKind;
  homeTx: number;
  homeTy: number;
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
  /** True for raid-wave attackers that march into town, ignore safe sanctuary, and never respawn */
  isRaider?: boolean;
  /** Set while highway bandits are actively ambushing a physical Trade Caravan */
  ambushCaravanId?: string;
  /** True while surviving ambushers are fleeing with stolen cargo back to a camp chest or rival city */
  ambushFleeing?: boolean;
  retreatChestId?: string;
  retreatRivalCityId?: CityId;
  retreatTx?: number;
  retreatTy?: number;
  rivalCityId?: CityId;
  /** Resources looted by this raider/bandit from Town Chests or caravans (dropped back when killed!) */
  stolenLoot?: ItemStack[];
  lootedChestIds?: string[];
  // Transient A* navigation state
  navPath?: Array<{ tx: number; ty: number }> | null;
  navGoalTx?: number;
  navGoalTy?: number;
  navAgeSec?: number;
}

export interface RaidTargetBuilding {
  id: string;
  tx: number;
  ty: number;
  radius: number;
  isDefense: boolean;
}

export interface RaidTargetVillager {
  id: string;
  tx: number;
  ty: number;
}

export interface RaidTargetChest {
  id: string;
  tx: number;
  ty: number;
}

export interface RaidCombatContext {
  buildings: readonly RaidTargetBuilding[];
  villagers: readonly RaidTargetVillager[];
  chests: readonly RaidTargetChest[];
  townCenterTx: number;
  townCenterTy: number;
}

export interface EnemyStrikeEvent {
  enemy: EnemyInstance;
  damage: number;
  isProjectile?: boolean;
  targetKind?: 'player' | 'villager' | 'building' | 'chest';
  targetId?: string;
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
const CAMP_SAFE_CENTER_TX = 89.5;
const CAMP_SAFE_CENTER_TY = 89.5;
const CAMP_SAFE_RADIUS_TILES = 10.5;

const INITIAL_ENEMY_SPAWNS: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }> = [
  // Spacious Wilderness — Wild Forest Boars (well-spaced across western & northern timberlands)
  { id: 'boar-west-1', kind: 'wild_boar', tx: 66.0, ty: 95.5 },
  { id: 'boar-nw-1', kind: 'wild_boar', tx: 70.5, ty: 62.5 },
  { id: 'boar-nw-2', kind: 'wild_boar', tx: 68.0, ty: 66.0 },
  { id: 'boar-sw-1', kind: 'wild_boar', tx: 72.5, ty: 112.0 },
  // Spacious Wilderness — Highland Wolves (southern, southeastern & eastern quarry woods)
  { id: 'wolf-se-1', kind: 'highland_wolf', tx: 113.5, ty: 111.0 },
  { id: 'wolf-south-1', kind: 'highland_wolf', tx: 92.0, ty: 117.5 },
  { id: 'wolf-south-2', kind: 'highland_wolf', tx: 96.5, ty: 119.5 },
  { id: 'wolf-east-1', kind: 'highland_wolf', tx: 116.5, ty: 91.5 },

  // BANDIT CAMP #1 — Mid-NE Bandit Scout Outpost (guarding captive Elara ~21 tiles NE of Camp!)
  { id: 'bandit-outpost-1', kind: 'bandit_scout', tx: 94.2, ty: 69.8 },
  { id: 'bandit-outpost-2', kind: 'bandit_scout', tx: 95.6, ty: 68.4 },

  // BANDIT CAMP #2 — Far-NE WALLED BANDIT KING'S FORTRESS (3 Swordsmen + 2 Archers + Bandit King BOSS!)
  { id: 'bandit-sword-1', kind: 'bandit_swordsman', tx: 94.0, ty: 40.6 },
  { id: 'bandit-sword-2', kind: 'bandit_swordsman', tx: 98.0, ty: 40.6 },
  { id: 'bandit-sword-3', kind: 'bandit_swordsman', tx: 96.0, ty: 39.3 },
  { id: 'bandit-archer-1', kind: 'bandit_archer', tx: 93.2, ty: 37.0 },
  { id: 'bandit-archer-2', kind: 'bandit_archer', tx: 98.8, ty: 37.0 },
  { id: 'bandit-king', kind: 'bandit_king', tx: 96.0, ty: 37.1 },

  // BANDIT CAMP #3 — Western Raider Stockade (~37 tiles NW of Camp: 2 Swordsmen + 1 Archer!)
  { id: 'bandit-west-sword-1', kind: 'bandit_swordsman', tx: 55.2, ty: 83.4 },
  { id: 'bandit-west-sword-2', kind: 'bandit_swordsman', tx: 53.0, ty: 83.2 },
  { id: 'bandit-west-archer-1', kind: 'bandit_archer', tx: 54.4, ty: 80.8 },

  // BANDIT CAMP #4 — Southern Toll Camp (~39 tiles SW of Camp: 2 Swordsmen + 1 Archer!)
  { id: 'bandit-south-sword-1', kind: 'bandit_swordsman', tx: 83.0, ty: 127.0 },
  { id: 'bandit-south-sword-2', kind: 'bandit_swordsman', tx: 81.2, ty: 129.6 },
  { id: 'bandit-south-archer-1', kind: 'bandit_archer', tx: 80.4, ty: 127.8 },

  // BANDIT CAMP #5 — Eastern Quarry Raider Camp (~42 tiles SE/East of Camp: 2 Swordsmen + 2 Archers!)
  { id: 'bandit-east-sword-1', kind: 'bandit_swordsman', tx: 130.6, ty: 88.6 },
  { id: 'bandit-east-sword-2', kind: 'bandit_swordsman', tx: 132.4, ty: 89.6 },
  { id: 'bandit-east-archer-1', kind: 'bandit_archer', tx: 131.8, ty: 86.4 },
  { id: 'bandit-east-archer-2', kind: 'bandit_archer', tx: 134.2, ty: 87.8 },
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
  readonly projectiles: EnemyProjectile[] = [];
  private spawnSpecs: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }> = INITIAL_ENEMY_SPAWNS;
  private nextProjectileId = 1;

  constructor(spawns?: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }>) {
    if (spawns) this.spawnSpecs = spawns;
    this.resetToInitialSpawns();
  }

  /** Updates active spawn definitions from the current seeded world blueprint */
  setSpawnSpecs(spawns: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }>): void {
    this.spawnSpecs = spawns;
  }

  resetToInitialSpawns(spawns?: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }>): void {
    if (spawns) this.spawnSpecs = spawns;
    this.enemies.length = 0;
    this.projectiles.length = 0;
    for (const sp of this.spawnSpecs) {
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

  /** Shifts any enemy home/live position out of walls, buildings, props, or water. */
  sanitizePositions(findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number }): void {
    for (const e of this.enemies) {
      const safeHome = findSafeSpawn(e.homeTx, e.homeTy);
      e.homeTx = safeHome.tx;
      e.homeTy = safeHome.ty;
      if (e.state !== 'dead') {
        const safePos = findSafeSpawn(e.tx, e.ty);
        e.tx = safePos.tx;
        e.ty = safePos.ty;
        e.patrolTargetTx = safePos.tx;
        e.patrolTargetTy = safePos.ty;
      }
    }
  }

  /** Spawns an active raid wave of non-respawning attackers targeting town. */
  spawnRaidWave(specs: ReadonlyArray<{ id: string; kind: EnemyKind; tx: number; ty: number }>): EnemyInstance[] {
    const spawned: EnemyInstance[] = [];
    for (const sp of specs) {
      const def = ENEMY_DEFS[sp.kind];
      const inst: EnemyInstance = {
        id: sp.id,
        kind: sp.kind,
        homeTx: sp.tx,
        homeTy: sp.ty,
        tx: sp.tx,
        ty: sp.ty,
        facing: 'SW',
        hp: def.maxHp,
        maxHp: def.maxHp,
        state: 'chase',
        stateTimer: 0.4,
        windupDuration: def.windupSec,
        attackCooldown: 0.35,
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
        isRaider: true,
        stolenLoot: [],
        lootedChestIds: [],
      };
      this.enemies.push(inst);
      spawned.push(inst);
    }
    return spawned;
  }

  getActiveRaiders(): EnemyInstance[] {
    return this.enemies.filter((e) => e.isRaider && e.state !== 'dead');
  }

  /** Returns bandit camps that still have at least 1 living stationary bandit defender near their loot chest. */
  getActiveBanditCamps(storage: StorageManager): ActiveBanditCampInfo[] {
    const camps: ActiveBanditCampInfo[] = [];
    for (const chest of storage.getOverworldChests()) {
      if (!isBanditLootChestId(chest.id)) continue;
      let defendersAlive = 0;
      for (const e of this.enemies) {
        if (e.isRaider || e.ambushCaravanId || e.ambushFleeing || e.state === 'dead') continue;
        if (!e.kind.startsWith('bandit_')) continue;
        if (Math.hypot(e.homeTx - chest.tx, e.homeTy - chest.ty) <= 14) {
          defendersAlive++;
        }
      }
      if (defendersAlive > 0) {
        camps.push({
          chestId: chest.id,
          label: chest.label,
          tx: chest.tx,
          ty: chest.ty,
          defendersAlive,
        });
      }
    }
    return camps;
  }

  /** Spawns 1-2 highway bandit ambushers (or rival city privateers) attacking a physical Trade Caravan on the frontier road. */
  spawnCaravanAmbushers(
    caravanId: string,
    tx: number,
    ty: number,
    count: number,
    findSafeSpawn?: (tx: number, ty: number) => { tx: number; ty: number },
    options?: { rivalCityId?: CityId },
  ): EnemyInstance[] {
    const spawned: EnemyInstance[] = [];
    const total = Math.max(1, Math.min(2, Math.floor(count)));
    const isPrivateer = Boolean(options?.rivalCityId);
    for (let i = 0; i < total; i++) {
      const kind: EnemyKind = isPrivateer
        ? i === 0
          ? 'bandit_swordsman'
          : 'bandit_crossbowman'
        : i === 0
          ? 'bandit_scout'
          : 'bandit_swordsman';
      const def = ENEMY_DEFS[kind];
      const angle = (i === 0 ? -0.9 : 1.1);
      const rawTx = tx + Math.cos(angle) * 1.4;
      const rawTy = ty + Math.sin(angle) * 1.4;
      const safe = findSafeSpawn ? findSafeSpawn(rawTx, rawTy) : { tx: rawTx, ty: rawTy };
      const inst: EnemyInstance = {
        id: `${isPrivateer ? 'privateer' : 'ambush'}-${caravanId}-${i}-${Date.now().toString(36)}`,
        kind,
        homeTx: safe.tx,
        homeTy: safe.ty,
        tx: safe.tx,
        ty: safe.ty,
        facing: i === 0 ? 'SE' : 'SW',
        hp: def.maxHp,
        maxHp: def.maxHp,
        state: 'patrol',
        stateTimer: 0.4,
        windupDuration: def.windupSec,
        attackCooldown: 0.45,
        hitFlashTimer: 0,
        respawnTimer: 0,
        patrolTargetTx: tx,
        patrolTargetTy: ty,
        lungeDirX: 0,
        lungeDirY: 1,
        lungeDidHit: false,
        knockVx: 0,
        knockVy: 0,
        walkPhase: 0,
        ambushCaravanId: caravanId,
        rivalCityId: options?.rivalCityId,
        stolenLoot: [],
        lootedChestIds: [],
      };
      this.enemies.push(inst);
      spawned.push(inst);
    }
    return spawned;
  }

  getAmbushersForCaravan(caravanId: string): EnemyInstance[] {
    return this.enemies.filter((e) => e.ambushCaravanId === caravanId && e.state !== 'dead');
  }

  /** Transfers stolen caravan cargo onto the surviving ambusher's `stolenLoot` and starts retreat to camp chest or rival city! */
  attachStolenLootToAmbushers(
    caravanId: string,
    cargo: ReadonlyArray<{ itemId: ItemId; count: number }>,
    retreat?: {
      kind: 'bandit_camp' | 'rival_city';
      chestId?: string;
      rivalCityId?: CityId;
      tx: number;
      ty: number;
    },
  ): void {
    const living = this.getAmbushersForCaravan(caravanId);
    if (living.length > 0) {
      const holder = living[0];
      if (!holder.stolenLoot) holder.stolenLoot = [];
      for (const c of cargo) {
        if (c.count <= 0) continue;
        const existing = holder.stolenLoot.find((s) => s.itemId === c.itemId);
        if (existing) existing.count += c.count;
        else holder.stolenLoot.push({ itemId: c.itemId, count: c.count });
      }
    }
    for (const e of living) {
      e.ambushCaravanId = undefined;
      e.ambushFleeing = true;
      if (retreat) {
        e.retreatTx = retreat.tx;
        e.retreatTy = retreat.ty;
        e.homeTx = retreat.tx;
        e.homeTy = retreat.ty;
        if (retreat.kind === 'bandit_camp') {
          e.retreatChestId = retreat.chestId;
        } else {
          e.retreatRivalCityId = retreat.rivalCityId;
        }
      }
    }
  }

  getActiveRaiderCount(): number {
    let count = 0;
    for (const e of this.enemies) {
      if (e.isRaider && e.state !== 'dead') count++;
    }
    return count;
  }

  clearActiveRaiders(): void {
    const raiderIds = new Set<string>();
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].isRaider) {
        raiderIds.add(this.enemies[i].id);
        this.enemies.splice(i, 1);
      }
    }
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (raiderIds.has(this.projectiles[i].ownerId)) {
        this.projectiles.splice(i, 1);
      }
    }
  }

  /**
   * Advances all enemy AI, telegraphed windups, knockback, stagger, and respawn timers.
   * Returns any enemy strikes connecting with the player, villagers, buildings, or chests.
   */
  update(
    dt: number,
    playerTx: number,
    playerTy: number,
    playerAlive: boolean,
    resolveMove: (tx: number, ty: number, fromTx?: number, fromTy?: number) => { tx: number; ty: number },
    findSafeSpawn?: (tx: number, ty: number) => { tx: number; ty: number },
    enforceCampSanctuary = true,
    raidContext?: RaidCombatContext,
    storage?: StorageManager,
    onLootDelivered?: (ev: StolenLootDeliveredEvent) => void,
    findPath?: (startTx: number, startTy: number, goalTx: number, goalTy: number) => Array<{ tx: number; ty: number }>,
  ): EnemyStrikeEvent[] {
    const stepWithPath = (e: EnemyInstance, gx: number, gy: number, speed: number): { tx: number; ty: number; movedDist: number; intended: number } => {
      const distGoal = Math.hypot(gx - e.tx, gy - e.ty);
      let tx = gx;
      let ty = gy;
      if (findPath && distGoal > 2.4) {
        e.navAgeSec = (e.navAgeSec ?? 0) + dt;
        const goalMoved = Math.hypot(gx - (e.navGoalTx ?? -999), gy - (e.navGoalTy ?? -999)) > 1.3;
        if (!e.navPath || e.navPath.length === 0 || goalMoved || e.navAgeSec > 2.2) {
          const p = findPath(e.tx, e.ty, gx, gy);
          e.navPath = p.length > 0 ? p : null;
          e.navGoalTx = gx;
          e.navGoalTy = gy;
          e.navAgeSec = 0;
        }
        if (e.navPath && e.navPath.length > 0) {
          while (e.navPath.length > 1 && Math.hypot(e.navPath[0].tx - e.tx, e.navPath[0].ty - e.ty) <= 0.48) {
            e.navPath.shift();
          }
          tx = e.navPath[0].tx;
          ty = e.navPath[0].ty;
        }
      } else {
        e.navPath = null;
      }
      const dx = tx - e.tx;
      const dy = ty - e.ty;
      const d = Math.max(0.01, Math.hypot(dx, dy));
      const intended = speed * dt;
      const moved = resolveMove(e.tx + (dx / d) * intended, e.ty + (dy / d) * intended, e.tx, e.ty);
      const movedDist = Math.hypot(moved.tx - e.tx, moved.ty - e.ty);
      if (intended > 0.005 && movedDist < intended * 0.4) {
        e.navPath = null;
      }
      return { tx: moved.tx, ty: moved.ty, movedDist, intended };
    };
    const strikes: EnemyStrikeEvent[] = [];
    const playerInCampSanctuary =
      enforceCampSanctuary &&
      Math.hypot(playerTx - CAMP_SAFE_CENTER_TX, playerTy - CAMP_SAFE_CENTER_TY) < CAMP_SAFE_RADIUS_TILES;

    for (let ei = this.enemies.length - 1; ei >= 0; ei--) {
      const e = this.enemies[ei];
      const def = ENEMY_DEFS[e.kind];
      if (e.hitFlashTimer > 0) e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt);

      if (e.state === 'dead') {
        if (e.isRaider || e.ambushCaravanId || e.ambushFleeing) {
          this.enemies.splice(ei, 1);
          continue;
        }
        e.respawnTimer -= dt;
        const distHomePlayer = Math.hypot(playerTx - e.homeTx, playerTy - e.homeTy);
        if (e.respawnTimer <= 0 && distHomePlayer > 9.5) {
          const safe = findSafeSpawn
            ? findSafeSpawn(e.homeTx, e.homeTy)
            : resolveMove(e.homeTx, e.homeTy, e.homeTx, e.homeTy);
          e.tx = safe.tx;
          e.ty = safe.ty;
          e.patrolTargetTx = safe.tx;
          e.patrolTargetTy = safe.ty;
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
        const res = resolveMove(e.tx + e.knockVx * dt, e.ty + e.knockVy * dt, e.tx, e.ty);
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

      // Fleeing highway ambushers / rival privateers haul stolen cargo back to their camp chest or rival city!
      if (
        e.ambushFleeing &&
        e.retreatTx !== undefined &&
        e.retreatTy !== undefined &&
        e.state !== 'windup' &&
        e.state !== 'lunge'
      ) {
        const distPlayerFlee = playerAlive ? Math.hypot(playerTx - e.tx, playerTy - e.ty) : Infinity;
        if (distPlayerFlee > 4.5) {
          const rx = e.retreatTx - e.tx;
          const ry = e.retreatTy - e.ty;
          const rDist = Math.hypot(rx, ry);
          if (rDist <= 2.2) {
            if (e.stolenLoot && e.stolenLoot.length > 0) {
              const delivered = e.stolenLoot.map((s) => ({ ...s }));
              if (e.retreatChestId && storage) {
                for (const s of delivered) {
                  storage.addItemToChest(e.retreatChestId, s.itemId, s.count);
                }
                onLootDelivered?.({
                  kind: 'bandit_camp',
                  chestId: e.retreatChestId,
                  chestLabel: storage.getChest(e.retreatChestId)?.label,
                  items: delivered,
                });
              } else if (e.retreatRivalCityId) {
                onLootDelivered?.({
                  kind: 'rival_city',
                  rivalCityId: e.retreatRivalCityId,
                  items: delivered,
                });
              }
              e.stolenLoot = [];
            }
            this.enemies.splice(ei, 1);
            continue;
          }
          e.facing = facingFromDelta(rx, ry, e.facing);
          const moved = resolveMove(
            e.tx + (rx / rDist) * def.chaseSpeed * 0.92 * dt,
            e.ty + (ry / rDist) * def.chaseSpeed * 0.92 * dt,
            e.tx,
            e.ty,
          );
          e.tx = moved.tx;
          e.ty = moved.ty;
          e.walkPhase += dt * 9;
          continue;
        }
      }

      // Dedicated Raider AI: ignores camp sanctuary & leash, attacks player/villagers/walls/chests/buildings!
      if (e.isRaider && raidContext) {
        let tgtKind: 'player' | 'villager' | 'building' | 'chest' | 'town' = 'town';
        let tgtId: string | undefined;
        let tgtTx = raidContext.townCenterTx;
        let tgtTy = raidContext.townCenterTy;
        let tgtRadius = 0.5;

        const distPlayer = playerAlive ? Math.hypot(playerTx - e.tx, playerTy - e.ty) : Infinity;
        let bestVillager: RaidTargetVillager | null = null;
        let bestVillagerDist = 6.2;
        for (const v of raidContext.villagers) {
          const d = Math.hypot(v.tx - e.tx, v.ty - e.ty);
          if (d < bestVillagerDist) {
            bestVillagerDist = d;
            bestVillager = v;
          }
        }
        let bestDef: RaidTargetBuilding | null = null;
        let bestDefDist = 2.6;
        for (const b of raidContext.buildings) {
          if (!b.isDefense) continue;
          const d = Math.hypot(b.tx - e.tx, b.ty - e.ty) - b.radius * 0.5;
          if (d < bestDefDist) {
            bestDefDist = d;
            bestDef = b;
          }
        }
        let bestChest: RaidTargetChest | null = null;
        let bestChestDist = 4.5;
        if (!e.stolenLoot || e.stolenLoot.length === 0) {
          for (const c of raidContext.chests) {
            if (e.lootedChestIds?.includes(c.id)) continue;
            const d = Math.hypot(c.tx - e.tx, c.ty - e.ty);
            if (d < bestChestDist) {
              bestChestDist = d;
              bestChest = c;
            }
          }
        }
        let bestBld: RaidTargetBuilding | null = null;
        let bestBldDist = Infinity;
        for (const b of raidContext.buildings) {
          if (b.isDefense) continue;
          const d = Math.hypot(b.tx - e.tx, b.ty - e.ty);
          if (d < bestBldDist) {
            bestBldDist = d;
            bestBld = b;
          }
        }

        if (distPlayer <= 6.8 && distPlayer <= bestVillagerDist + 0.5) {
          tgtKind = 'player';
          tgtTx = playerTx;
          tgtTy = playerTy;
          tgtRadius = 0.4;
        } else if (bestVillager) {
          tgtKind = 'villager';
          tgtId = bestVillager.id;
          tgtTx = bestVillager.tx;
          tgtTy = bestVillager.ty;
          tgtRadius = 0.4;
        } else if (bestDef) {
          tgtKind = 'building';
          tgtId = bestDef.id;
          tgtTx = bestDef.tx;
          tgtTy = bestDef.ty;
          tgtRadius = bestDef.radius;
        } else if (bestChest) {
          tgtKind = 'chest';
          tgtId = bestChest.id;
          tgtTx = bestChest.tx;
          tgtTy = bestChest.ty;
          tgtRadius = 0.5;
        } else if (bestBld) {
          tgtKind = 'building';
          tgtId = bestBld.id;
          tgtTx = bestBld.tx;
          tgtTy = bestBld.ty;
          tgtRadius = bestBld.radius;
        }

        const dx = tgtTx - e.tx;
        const dy = tgtTy - e.ty;
        const dist = Math.hypot(dx, dy);
        const effRange = def.isRanged && (tgtKind === 'player' || tgtKind === 'villager')
          ? def.attackRange
          : Math.max(1.65, def.attackRange + tgtRadius * 0.65);

        if (e.state === 'windup') {
          e.facing = facingFromDelta(dx, dy, e.facing);
          e.stateTimer -= dt;
          if (e.stateTimer <= 0) {
            const len = Math.max(0.01, dist);
            if (def.isRanged && (tgtKind === 'player' || tgtKind === 'villager')) {
              const isBolt = e.kind === 'bandit_crossbowman';
              const arrowSpeed = isBolt ? 11.2 : 8.6;
              this.projectiles.push({
                id: this.nextProjectileId++,
                ownerId: e.id,
                tx: e.tx,
                ty: e.ty,
                vx: (dx / len) * arrowSpeed,
                vy: (dy / len) * arrowSpeed,
                damage: def.damage,
                lifeSec: 1.65,
                isBolt,
              });
              e.attackCooldown = def.attackCooldownSec;
              e.state = 'chase';
            } else if (tgtKind === 'building' && tgtId) {
              strikes.push({ enemy: e, damage: def.damage, targetKind: 'building', targetId: tgtId });
              e.attackCooldown = def.attackCooldownSec;
              e.state = 'chase';
            } else if (tgtKind === 'chest' && tgtId) {
              strikes.push({ enemy: e, damage: 0, targetKind: 'chest', targetId: tgtId });
              e.lootedChestIds = [...(e.lootedChestIds ?? []), tgtId];
              e.attackCooldown = def.attackCooldownSec + 0.6;
              e.state = 'chase';
            } else if (tgtKind === 'villager' && tgtId) {
              strikes.push({ enemy: e, damage: def.damage, targetKind: 'villager', targetId: tgtId });
              e.attackCooldown = def.attackCooldownSec;
              e.state = 'chase';
            } else {
              e.lungeDirX = dx / len;
              e.lungeDirY = dy / len;
              e.lungeDidHit = false;
              e.state = 'lunge';
              e.stateTimer = def.isBoss ? 0.24 : 0.2;
            }
          }
          continue;
        }

        if (e.state === 'lunge') {
          e.stateTimer -= dt;
          const stepSpeed = def.chaseSpeed * 2.05;
          const moved = resolveMove(e.tx + e.lungeDirX * stepSpeed * dt, e.ty + e.lungeDirY * stepSpeed * dt, e.tx, e.ty);
          e.tx = moved.tx;
          e.ty = moved.ty;
          e.walkPhase += dt * 12;
          if (!e.lungeDidHit && playerAlive && Math.hypot(playerTx - e.tx, playerTy - e.ty) <= def.attackRange * 0.95) {
            e.lungeDidHit = true;
            strikes.push({ enemy: e, damage: def.damage, targetKind: 'player' });
          }
          if (e.stateTimer <= 0) {
            e.attackCooldown = def.attackCooldownSec;
            e.state = 'chase';
          }
          continue;
        }

        e.facing = facingFromDelta(dx, dy, e.facing);
        if (tgtKind !== 'town' && dist <= effRange && e.attackCooldown <= 0) {
          e.state = 'windup';
          e.windupDuration = def.windupSec;
          e.stateTimer = def.windupSec;
          continue;
        }

        if (dist > Math.max(0.9, effRange * 0.72)) {
          const s = stepWithPath(e, tgtTx, tgtTy, def.chaseSpeed);
          const intendedStep = s.intended;
          const actualStep = s.movedDist;
          e.tx = s.tx;
          e.ty = s.ty;
          e.walkPhase += dt * 9;

          // If blocked by a player-built wall or closed gate, bash straight through it!
          if (intendedStep > 0.005 && actualStep < intendedStep * 0.45 && e.attackCooldown <= 0) {
            let blocker: RaidTargetBuilding | null = null;
            let blockerDist = 3.2;
            for (const b of raidContext.buildings) {
              if (!b.isDefense) continue;
              const bd = Math.hypot(b.tx - e.tx, b.ty - e.ty);
              if (bd < blockerDist) {
                blockerDist = bd;
                blocker = b;
              }
            }
            if (blocker) {
              strikes.push({ enemy: e, damage: def.damage, targetKind: 'building', targetId: blocker.id });
              e.attackCooldown = def.attackCooldownSec;
            }
          }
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
          if (def.isRanged) {
            // Bandit Archers fire wooden arrows; elite Crossbowmen fire faster heavy steel bolts!
            const isBolt = e.kind === 'bandit_crossbowman';
            const arrowSpeed = isBolt ? 11.2 : 8.6;
            this.projectiles.push({
              id: this.nextProjectileId++,
              ownerId: e.id,
              tx: e.tx,
              ty: e.ty,
              vx: (dpx / len) * arrowSpeed,
              vy: (dpy / len) * arrowSpeed,
              damage: def.damage,
              lifeSec: 1.55,
              isBolt,
            });
            e.attackCooldown = def.attackCooldownSec;
            e.state = 'chase';
          } else {
            e.lungeDirX = dpx / len;
            e.lungeDirY = dpy / len;
            e.lungeDidHit = false;
            e.state = 'lunge';
            e.stateTimer = def.isBoss ? 0.24 : 0.2;
          }
        }
        continue;
      }

      if (e.state === 'lunge') {
        e.stateTimer -= dt;
        const stepSpeed = def.chaseSpeed * 2.15;
        const moved = resolveMove(e.tx + e.lungeDirX * stepSpeed * dt, e.ty + e.lungeDirY * stepSpeed * dt, e.tx, e.ty);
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
          const s = stepWithPath(e, e.homeTx, e.homeTy, def.chaseSpeed * 0.9);
          e.tx = s.tx;
          e.ty = s.ty;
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
        // Ranged archers kite back gently if the hero gets right in their face, otherwise hold firing range!
        if (def.isRanged) {
          if (distPlayer < 3.4) {
            const nx = -dpx / Math.max(0.01, distPlayer);
            const ny = -dpy / Math.max(0.01, distPlayer);
            const moved = resolveMove(
              e.tx + nx * def.chaseSpeed * 0.72 * dt,
              e.ty + ny * def.chaseSpeed * 0.72 * dt,
              e.tx,
              e.ty,
            );
            e.tx = moved.tx;
            e.ty = moved.ty;
            e.walkPhase += dt * 7;
          } else if (distPlayer > def.attackRange * 0.88) {
            const nx = dpx / Math.max(0.01, distPlayer);
            const ny = dpy / Math.max(0.01, distPlayer);
            const moved = resolveMove(e.tx + nx * def.chaseSpeed * dt, e.ty + ny * def.chaseSpeed * dt, e.tx, e.ty);
            e.tx = moved.tx;
            e.ty = moved.ty;
            e.walkPhase += dt * 8;
          }
          continue;
        }
        if (distPlayer > def.attackRange * 0.72) {
          const nx = dpx / Math.max(0.01, distPlayer);
          const ny = dpy / Math.max(0.01, distPlayer);
          // Prevent crossing into central camp clearing sanctuary
          const candTx = e.tx + nx * def.chaseSpeed * dt;
          const candTy = e.ty + ny * def.chaseSpeed * dt;
          if (
            !enforceCampSanctuary ||
            Math.hypot(candTx - CAMP_SAFE_CENTER_TX, candTy - CAMP_SAFE_CENTER_TY) >= CAMP_SAFE_RADIUS_TILES
          ) {
            const s = stepWithPath(e, playerTx, playerTy, def.chaseSpeed);
            e.tx = s.tx;
            e.ty = s.ty;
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
          e.tx,
          e.ty,
        );
        e.tx = moved.tx;
        e.ty = moved.ty;
        e.walkPhase += dt * 5;
      } else if (e.stateTimer <= 0) {
        const angle = Math.random() * Math.PI * 2;
        const rad = 0.8 + Math.random() * 1.8;
        const candTx = e.homeTx + Math.cos(angle) * rad;
        const candTy = e.homeTy + Math.sin(angle) * rad;
        if (
          !enforceCampSanctuary ||
          Math.hypot(candTx - CAMP_SAFE_CENTER_TX, candTy - CAMP_SAFE_CENTER_TY) >= CAMP_SAFE_RADIUS_TILES + 0.6
        ) {
          e.patrolTargetTx = candTx;
          e.patrolTargetTy = candTy;
        }
        e.stateTimer = 2.2 + Math.random() * 2.4;
      }
    }

    // Advance flying Bandit Archer arrows (blocked cleanly by palisade walls/trees; hits player for Dodge/Parry!)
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
      // Stop arrow cleanly if it slams into a solid wall, gate, or tree!
      if (Math.hypot(moved.tx - nextTx, moved.ty - nextTy) > 0.09) {
        this.projectiles.splice(i, 1);
        continue;
      }
      p.tx = moved.tx;
      p.ty = moved.ty;

      if (playerAlive && Math.hypot(playerTx - p.tx, playerTy - p.ty) <= 0.78) {
        const owner = this.enemies.find((en) => en.id === p.ownerId) ?? this.enemies[0];
        if (owner) {
          strikes.push({ enemy: owner, damage: p.damage, isProjectile: true, targetKind: 'player' });
        }
        this.projectiles.splice(i, 1);
      } else if (raidContext) {
        let hitSomething = false;
        for (const v of raidContext.villagers) {
          if (Math.hypot(v.tx - p.tx, v.ty - p.ty) <= 0.72) {
            const owner = this.enemies.find((en) => en.id === p.ownerId) ?? this.enemies[0];
            if (owner) {
              strikes.push({
                enemy: owner,
                damage: p.damage,
                isProjectile: true,
                targetKind: 'villager',
                targetId: v.id,
              });
            }
            this.projectiles.splice(i, 1);
            hitSomething = true;
            break;
          }
        }
        if (hitSomething) continue;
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
    parryCritMult = 1.75,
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
      const dmg = Math.max(1, Math.round(wasStaggered ? baseDamage * parryCritMult : baseDamage));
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

      const combinedDrops = killed
        ? [...def.drops, ...(e.stolenLoot ?? [])]
        : [];
      results.push({
        enemy: e,
        damageDealt: dmg,
        wasCrit: wasStaggered,
        killed,
        xpReward: killed ? def.xpReward : 0,
        drops: combinedDrops,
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
    const combinedDrops = killed ? [...def.drops, ...(e.stolenLoot ?? [])] : [];
    return { hit: true, killed, damageDealt: dmg, drops: combinedDrops };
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
      isRaider: e.isRaider || undefined,
      stolenLoot: e.stolenLoot && e.stolenLoot.length > 0 ? e.stolenLoot.map((s) => ({ ...s })) : undefined,
    }));
  }

  deserialize(saved?: EnemySaveState[]): void {
    this.resetToInitialSpawns();
    if (!saved || saved.length === 0) return;
    for (const s of saved) {
      if (s.isRaider) {
        if (s.dead || s.hp <= 0) continue;
        const kind = (s.kind in ENEMY_DEFS ? s.kind : 'bandit_scout') as EnemyKind;
        const def = ENEMY_DEFS[kind];
        this.enemies.push({
          id: s.id,
          kind,
          homeTx: s.tx,
          homeTy: s.ty,
          tx: s.tx,
          ty: s.ty,
          facing: 'SW',
          hp: Math.max(1, Math.min(def.maxHp, Math.round(s.hp))),
          maxHp: def.maxHp,
          state: 'chase',
          stateTimer: 0.4,
          windupDuration: def.windupSec,
          attackCooldown: 0.4,
          hitFlashTimer: 0,
          respawnTimer: 0,
          patrolTargetTx: s.tx,
          patrolTargetTy: s.ty,
          lungeDirX: 0,
          lungeDirY: 1,
          lungeDidHit: false,
          knockVx: 0,
          knockVy: 0,
          walkPhase: 0,
          isRaider: true,
          stolenLoot: s.stolenLoot ? s.stolenLoot.map((it) => ({ ...it })) : [],
          lootedChestIds: [],
        });
        continue;
      }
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
