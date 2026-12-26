import type { BuildingManager } from './buildings';
import type { EnemyKind, EnemyManager } from './enemies';
import { TOWN_CENTER_TX, TOWN_CENTER_TY } from './storage';
import type { VillagerManager } from './villagers';

/**
 * Pure TypeScript Village Defense & Advance-Alarm Raid Simulation (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Confirmed Core Loop 3 Rules:
 *  - Early-game safety: Raids never trigger while the player is brand new at the starter tent.
 *    Eligibility unlocks once Lv. 2+, >= 1 resident villager, a completed building, or upgraded tent.
 *  - Advance Alarm: Every raid enters a 40s `warning` phase announcing faction, wave, direction,
 *    and raider count before spawning enemies at the forest perimeter (never blindside raids!).
 *  - High stakes: Raiders attack player, villagers (permanent death), fortifications & buildings
 *    (`damaged` / breached), and unprotected Town Chests (looted resources drop back when slain).
 */

export type RaidPhase = 'peace' | 'warning' | 'active';
export type RaidFactionKind = 'wildlife' | 'bandit_raiders' | 'ironclad_warband' | 'rival_city';

export interface HostileCityRef {
  readonly id: string;
  readonly name: string;
  readonly centerTx: number;
  readonly centerTy: number;
}

export const PEACE_DURATION_FIRST_SEC = 210; // 3.5 min once village is eligible
export const PEACE_DURATION_NEXT_SEC = 270; // 4.5 min between waves
export const WARNING_DURATION_SEC = 40; // 40s advance alarm
export const MAX_RAID_ACTIVE_SEC = 180; // safety retreat cap
const RAID_SPAWN_DISTANCE_TILES = 24;

export interface FallenVillagerRecord {
  id: string;
  name: string;
  trait: string;
  waveNumber: number;
  factionLabel: string;
}

export interface RaidSaveState {
  phase: RaidPhase;
  waveNumber: number;
  nextRaidTimerSec: number;
  warningTimerSec: number;
  activeTimerSec: number;
  raidsDefended: number;
  faction: RaidFactionKind;
  rivalCityName?: string;
  approachAngle: number;
  approachLabel: string;
  spawnTx: number;
  spawnTy: number;
  plannedCount: number;
  totalWaveRaiders: number;
  fallenVillagers: FallenVillagerRecord[];
}

export interface RaidHudSnapshot {
  phase: RaidPhase;
  waveNumber: number;
  faction: RaidFactionKind;
  factionLabel: string;
  approachLabel: string;
  warningTimerSec: number;
  activeTimerSec: number;
  remainingRaiders: number;
  totalWaveRaiders: number;
  spawnTx: number;
  spawnTy: number;
  raidsDefended: number;
  resultFlash: 'none' | 'victory' | 'ended';
  resultLabel: string;
  fallenVillagers: readonly FallenVillagerRecord[];
}

export interface RaidEvent {
  type: 'warning_started' | 'raid_started' | 'raid_victory' | 'raid_ended';
  waveNumber: number;
  factionLabel: string;
  approachLabel: string;
  xpReward?: number;
  message: string;
}

export const RAID_FACTION_LABELS: Record<RaidFactionKind, string> = {
  wildlife: 'Wild Pack Stampede',
  bandit_raiders: 'Bandit Raiders',
  ironclad_warband: 'Ironclad Warband',
  rival_city: 'Rival City Warband',
};

function compassLabelFromTileDelta(dtx: number, dty: number): string {
  // Match screen-aligned 2:1 isometric axes: dxScr = dtx - dty, dyScr = dtx + dty
  const sx = dtx - dty;
  const sy = dtx + dty;
  const deg = (Math.atan2(sy, sx) * 180) / Math.PI;
  if (deg >= -22.5 && deg < 22.5) return 'East';
  if (deg >= 22.5 && deg < 67.5) return 'Southeast';
  if (deg >= 67.5 && deg < 112.5) return 'South';
  if (deg >= 112.5 && deg < 157.5) return 'Southwest';
  if (deg >= 157.5 || deg < -157.5) return 'West';
  if (deg >= -157.5 && deg < -112.5) return 'Northwest';
  if (deg >= -112.5 && deg < -67.5) return 'North';
  return 'Northeast';
}

function buildWaveComposition(wave: number, faction: RaidFactionKind): EnemyKind[] {
  const extra = Math.min(3, Math.floor(Math.max(0, wave - 1) / 2));
  if (faction === 'wildlife') {
    const kinds: EnemyKind[] = wave <= 1
      ? ['wild_boar', 'wild_boar', 'highland_wolf', 'highland_wolf']
      : ['wild_boar', 'wild_boar', 'wild_boar', 'highland_wolf', 'highland_wolf', 'highland_wolf'];
    for (let i = 0; i < extra && kinds.length < 7; i++) {
      kinds.push(i % 2 === 0 ? 'highland_wolf' : 'wild_boar');
    }
    return kinds;
  }
  if (faction === 'ironclad_warband' || faction === 'rival_city') {
    const kinds: EnemyKind[] = ['bandit_swordsman', 'bandit_swordsman', 'bandit_crossbowman', 'bandit_knight'];
    for (let i = 0; i < extra && kinds.length < 7; i++) {
      kinds.push(i % 2 === 0 ? 'bandit_swordsman' : 'bandit_crossbowman');
    }
    return kinds;
  }
  // bandit_raiders
  const kinds: EnemyKind[] = wave <= 1
    ? ['bandit_scout', 'bandit_scout', 'bandit_archer']
    : ['bandit_swordsman', 'bandit_swordsman', 'bandit_archer', 'bandit_archer'];
  for (let i = 0; i < extra && kinds.length < 7; i++) {
    kinds.push(i % 2 === 0 ? 'bandit_swordsman' : 'bandit_archer');
  }
  return kinds;
}

export class RaidManager {
  phase: RaidPhase = 'peace';
  waveNumber = 0;
  nextRaidTimerSec = PEACE_DURATION_FIRST_SEC;
  warningTimerSec = 0;
  activeTimerSec = 0;
  raidsDefended = 0;
  faction: RaidFactionKind = 'bandit_raiders';
  rivalCityName?: string;
  approachAngle = 0;
  approachLabel = 'Northeast';
  spawnTx = TOWN_CENTER_TX + 14;
  spawnTy = TOWN_CENTER_TY - 14;
  plannedCount = 0;
  totalWaveRaiders = 0;
  fallenVillagers: FallenVillagerRecord[] = [];

  private plannedKinds: EnemyKind[] = [];
  private resultFlash: 'none' | 'victory' | 'ended' = 'none';
  private resultFlashTimer = 0;
  private resultLabel = '';

  isVillageEligible(buildings: BuildingManager, villagers: VillagerManager, playerLevel: number): boolean {
    if (playerLevel >= 2) return true;
    if (villagers.getResidents().length >= 1) return true;
    for (const inst of buildings.getAll()) {
      if (inst.defId === 'camp_tent' && inst.tier >= 1) return true;
      if (inst.defId !== 'camp_tent' && inst.tier >= 1) return true;
    }
    return false;
  }

  private pickFactionForWave(wave: number, override?: RaidFactionKind): RaidFactionKind {
    if (override) return override;
    if (wave >= 3) return wave % 3 === 0 ? 'ironclad_warband' : wave % 2 === 0 ? 'wildlife' : 'bandit_raiders';
    return wave % 2 === 1 ? 'bandit_raiders' : 'wildlife';
  }

  private getActiveFactionLabel(): string {
    if (this.faction === 'rival_city' && this.rivalCityName) {
      return `${this.rivalCityName} Warband`;
    }
    return RAID_FACTION_LABELS[this.faction];
  }

  private scheduleIncomingRaid(
    wave: number,
    countdownSec: number,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
    factionOverride?: RaidFactionKind,
    hostileCities?: readonly HostileCityRef[],
    forceRivalCity = false,
  ): RaidEvent {
    this.phase = 'warning';
    this.waveNumber = wave;
    this.warningTimerSec = Math.max(1, countdownSec);
    this.rivalCityName = undefined;

    const chosenHostile =
      hostileCities &&
      hostileCities.length > 0 &&
      !factionOverride &&
      (forceRivalCity || Math.random() < 0.7)
        ? hostileCities[Math.floor(Math.random() * hostileCities.length)]
        : undefined;

    if (chosenHostile) {
      this.faction = 'rival_city';
      this.rivalCityName = chosenHostile.name;
      this.approachAngle = Math.atan2(
        chosenHostile.centerTy - TOWN_CENTER_TY,
        chosenHostile.centerTx - TOWN_CENTER_TX,
      );
    } else {
      this.faction = this.pickFactionForWave(wave, factionOverride);
      this.approachAngle = Math.random() * Math.PI * 2;
    }

    this.plannedKinds = buildWaveComposition(wave, this.faction);
    this.plannedCount = this.plannedKinds.length;
    this.totalWaveRaiders = this.plannedKinds.length;

    const rawTx = TOWN_CENTER_TX + Math.cos(this.approachAngle) * RAID_SPAWN_DISTANCE_TILES;
    const rawTy = TOWN_CENTER_TY + Math.sin(this.approachAngle) * RAID_SPAWN_DISTANCE_TILES;
    const safe = findSafeSpawn(rawTx, rawTy);
    this.spawnTx = safe.tx;
    this.spawnTy = safe.ty;
    this.approachLabel = compassLabelFromTileDelta(safe.tx - TOWN_CENTER_TX, safe.ty - TOWN_CENTER_TY);

    const fLabel = this.getActiveFactionLabel();
    return {
      type: 'warning_started',
      waveNumber: this.waveNumber,
      factionLabel: fLabel,
      approachLabel: this.approachLabel,
      message: `ALARM! ${fLabel} (Wave ${this.waveNumber}) approaching from the ${this.approachLabel} in ${Math.ceil(this.warningTimerSec)}s!`,
    };
  }

  private spawnActiveWave(
    enemies: EnemyManager,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
  ): RaidEvent {
    const kinds =
      this.plannedKinds.length > 0 ? this.plannedKinds : buildWaveComposition(Math.max(1, this.waveNumber), this.faction);
    const specs = kinds.map((kind, idx) => {
      const spreadAngle = this.approachAngle + Math.PI / 2;
      const offset = (idx - (kinds.length - 1) / 2) * 1.4;
      const rawTx = this.spawnTx + Math.cos(spreadAngle) * offset;
      const rawTy = this.spawnTy + Math.sin(spreadAngle) * offset;
      const safe = findSafeSpawn(rawTx, rawTy);
      return {
        id: `raider-w${this.waveNumber}-${idx}-${Date.now()}`,
        kind,
        tx: safe.tx,
        ty: safe.ty,
      };
    });
    enemies.spawnRaidWave(specs);
    this.phase = 'active';
    this.activeTimerSec = MAX_RAID_ACTIVE_SEC;
    this.warningTimerSec = 0;
    this.totalWaveRaiders = specs.length;
    this.plannedCount = specs.length;
    const fLabel = this.getActiveFactionLabel();
    return {
      type: 'raid_started',
      waveNumber: this.waveNumber,
      factionLabel: fLabel,
      approachLabel: this.approachLabel,
      message: `RAID BEGUN! ${specs.length} ${fLabel} attacking from the ${this.approachLabel}!`,
    };
  }

  update(
    dt: number,
    buildings: BuildingManager,
    villagers: VillagerManager,
    enemies: EnemyManager,
    playerLevel: number,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
    hostileCities?: readonly HostileCityRef[],
  ): RaidEvent[] {
    const events: RaidEvent[] = [];

    if (this.resultFlashTimer > 0) {
      this.resultFlashTimer = Math.max(0, this.resultFlashTimer - dt);
      if (this.resultFlashTimer <= 0) {
        this.resultFlash = 'none';
        this.resultLabel = '';
      }
    }

    if (this.phase === 'peace') {
      if (this.isVillageEligible(buildings, villagers, playerLevel)) {
        this.nextRaidTimerSec -= dt;
        if (this.nextRaidTimerSec <= 0) {
          events.push(
            this.scheduleIncomingRaid(
              this.waveNumber + 1,
              WARNING_DURATION_SEC,
              findSafeSpawn,
              undefined,
              hostileCities,
            ),
          );
        }
      }
      return events;
    }

    if (this.phase === 'warning') {
      this.warningTimerSec -= dt;
      if (this.warningTimerSec <= 0) {
        events.push(this.spawnActiveWave(enemies, findSafeSpawn));
      }
      return events;
    }

    // Active raid phase
    this.activeTimerSec -= dt;
    const remaining = enemies.getActiveRaiderCount();
    const fLabel = this.getActiveFactionLabel();
    if (remaining <= 0) {
      this.phase = 'peace';
      this.raidsDefended++;
      this.nextRaidTimerSec = PEACE_DURATION_NEXT_SEC;
      this.activeTimerSec = 0;
      const xpReward = 45 + this.waveNumber * 20;
      this.resultFlash = 'victory';
      this.resultFlashTimer = 6.0;
      this.resultLabel = `RAID REPELLED! Wave ${this.waveNumber} Defeated (+${xpReward} XP)`;
      events.push({
        type: 'raid_victory',
        waveNumber: this.waveNumber,
        factionLabel: fLabel,
        approachLabel: this.approachLabel,
        xpReward,
        message: `VICTORY! Repelled ${fLabel} (Wave ${this.waveNumber}) — +${xpReward} XP & Guard morale boosted!`,
      });
    } else if (this.activeTimerSec <= 0) {
      enemies.clearActiveRaiders();
      this.phase = 'peace';
      this.nextRaidTimerSec = PEACE_DURATION_NEXT_SEC;
      this.activeTimerSec = 0;
      this.resultFlash = 'ended';
      this.resultFlashTimer = 6.0;
      this.resultLabel = `RAID RETREATED — Inspect & Repair Damaged Structures`;
      events.push({
        type: 'raid_ended',
        waveNumber: this.waveNumber,
        factionLabel: fLabel,
        approachLabel: this.approachLabel,
        message: `The remaining ${fLabel} withdrew into the woods. Repair any damaged structures with your Hammer!`,
      });
    }

    return events;
  }

  /** Immediately triggers an advance alarm countdown (used by F3 Debug `Test Raid (5s)`). */
  triggerWarningNow(
    countdownSec: number,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
    factionOverride?: RaidFactionKind,
    hostileCities?: readonly HostileCityRef[],
  ): RaidEvent {
    this.resultFlash = 'none';
    this.resultFlashTimer = 0;
    return this.scheduleIncomingRaid(
      this.waveNumber + 1,
      countdownSec,
      findSafeSpawn,
      factionOverride,
      hostileCities,
      true,
    );
  }

  /** Starts a currently ticking warning raid immediately when the player clicks `Start Now`. */
  startWarningImmediately(
    enemies: EnemyManager,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
  ): RaidEvent | null {
    if (this.phase !== 'warning') return null;
    return this.spawnActiveWave(enemies, findSafeSpawn);
  }

  /** Clears any active or warning raid immediately (used by F3 Debug `End Raid`). */
  cancelActiveRaid(enemies: EnemyManager): void {
    enemies.clearActiveRaiders();
    this.phase = 'peace';
    this.warningTimerSec = 0;
    this.activeTimerSec = 0;
    this.plannedKinds = [];
    this.plannedCount = 0;
    this.totalWaveRaiders = 0;
    this.nextRaidTimerSec = PEACE_DURATION_NEXT_SEC;
    this.resultFlash = 'none';
    this.resultFlashTimer = 0;
    this.resultLabel = '';
  }

  recordFallenVillager(rec: FallenVillagerRecord): void {
    if (this.fallenVillagers.some((f) => f.id === rec.id)) return;
    this.fallenVillagers.push(rec);
  }

  getHudSnapshot(enemies: EnemyManager): RaidHudSnapshot {
    return {
      phase: this.phase,
      waveNumber: this.waveNumber,
      faction: this.faction,
      factionLabel: this.getActiveFactionLabel(),
      approachLabel: this.approachLabel,
      warningTimerSec: Math.max(0, this.warningTimerSec),
      activeTimerSec: Math.max(0, this.activeTimerSec),
      remainingRaiders: enemies.getActiveRaiderCount(),
      totalWaveRaiders: Math.max(1, this.totalWaveRaiders || this.plannedCount || 1),
      spawnTx: this.spawnTx,
      spawnTy: this.spawnTy,
      raidsDefended: this.raidsDefended,
      resultFlash: this.resultFlash,
      resultLabel: this.resultLabel,
      fallenVillagers: this.fallenVillagers,
    };
  }

  reset(): void {
    this.phase = 'peace';
    this.waveNumber = 0;
    this.nextRaidTimerSec = PEACE_DURATION_FIRST_SEC;
    this.warningTimerSec = 0;
    this.activeTimerSec = 0;
    this.raidsDefended = 0;
    this.faction = 'bandit_raiders';
    this.rivalCityName = undefined;
    this.approachAngle = 0;
    this.approachLabel = 'Northeast';
    this.spawnTx = TOWN_CENTER_TX + 14;
    this.spawnTy = TOWN_CENTER_TY - 14;
    this.plannedCount = 0;
    this.totalWaveRaiders = 0;
    this.plannedKinds = [];
    this.fallenVillagers = [];
    this.resultFlash = 'none';
    this.resultFlashTimer = 0;
    this.resultLabel = '';
  }

  serialize(): RaidSaveState {
    return {
      phase: this.phase,
      waveNumber: this.waveNumber,
      nextRaidTimerSec: Math.round(this.nextRaidTimerSec),
      warningTimerSec: Math.round(this.warningTimerSec),
      activeTimerSec: Math.round(this.activeTimerSec),
      raidsDefended: this.raidsDefended,
      faction: this.faction,
      rivalCityName: this.rivalCityName,
      approachAngle: this.approachAngle,
      approachLabel: this.approachLabel,
      spawnTx: this.spawnTx,
      spawnTy: this.spawnTy,
      plannedCount: this.plannedCount,
      totalWaveRaiders: this.totalWaveRaiders,
      fallenVillagers: this.fallenVillagers.map((f) => ({ ...f })),
    };
  }

  deserialize(saved?: RaidSaveState): void {
    if (!saved) {
      this.reset();
      return;
    }
    this.phase = saved.phase === 'warning' || saved.phase === 'active' ? saved.phase : 'peace';
    this.waveNumber = Math.max(0, Math.floor(saved.waveNumber ?? 0));
    this.nextRaidTimerSec = typeof saved.nextRaidTimerSec === 'number' ? saved.nextRaidTimerSec : PEACE_DURATION_FIRST_SEC;
    this.warningTimerSec = typeof saved.warningTimerSec === 'number' ? Math.max(0, saved.warningTimerSec) : 0;
    this.activeTimerSec = typeof saved.activeTimerSec === 'number' ? Math.max(0, saved.activeTimerSec) : 0;
    this.raidsDefended = Math.max(0, Math.floor(saved.raidsDefended ?? 0));
    this.faction =
      saved.faction === 'wildlife' ||
      saved.faction === 'ironclad_warband' ||
      saved.faction === 'rival_city'
        ? saved.faction
        : 'bandit_raiders';
    this.rivalCityName = typeof saved.rivalCityName === 'string' ? saved.rivalCityName : undefined;
    this.approachAngle = typeof saved.approachAngle === 'number' ? saved.approachAngle : 0;
    this.approachLabel = typeof saved.approachLabel === 'string' ? saved.approachLabel : 'Northeast';
    this.spawnTx = typeof saved.spawnTx === 'number' ? saved.spawnTx : TOWN_CENTER_TX + 14;
    this.spawnTy = typeof saved.spawnTy === 'number' ? saved.spawnTy : TOWN_CENTER_TY - 14;
    this.plannedCount = Math.max(0, Math.floor(saved.plannedCount ?? 0));
    this.totalWaveRaiders = Math.max(0, Math.floor(saved.totalWaveRaiders ?? this.plannedCount));
    this.plannedKinds =
      this.phase === 'warning' ? buildWaveComposition(Math.max(1, this.waveNumber), this.faction) : [];
    this.fallenVillagers = Array.isArray(saved.fallenVillagers)
      ? saved.fallenVillagers.map((f) => ({ ...f }))
      : [];
    this.resultFlash = 'none';
    this.resultFlashTimer = 0;
    this.resultLabel = '';
  }
}
