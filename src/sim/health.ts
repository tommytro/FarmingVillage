import type { Season } from '../engine/palette';
import { getItemDef, MEDICINE_ITEM_IDS, type ItemId } from './items';

/**
 * Pure TypeScript Villager Sickness, Post-Raid Injury & Healer Perks Module (`src/sim/`).
 * Zero PixiJS / DOM dependencies — solo-first, multiplayer & headless server ready!
 */

export type VillagerAilmentKind = 'wounded' | 'highland_fever' | 'winter_chills' | 'highland_plague';

export interface VillagerAilmentState {
  kind: VillagerAilmentKind;
  severity: 1 | 2 | 3;
  /** 0..100 — reaching 100 is fatal unless treated or stabilized by a Healer */
  progress: number;
  /** Seconds remaining where progression & HP drain are paused after triage/stabilization */
  stabilizedTimerSec: number;
}

export interface AilmentDef {
  readonly id: VillagerAilmentKind;
  readonly name: string;
  readonly severity: 1 | 2 | 3;
  readonly minMedicineTier: 1 | 2 | 3;
  readonly hpDrainPerSec: number;
  readonly progressPerSec: number;
  readonly moveSpeedMult: number;
  readonly workSpeedMult: number;
  readonly contagious: boolean;
  readonly contagionRadius: number;
  readonly contagionChance: number;
  readonly summary: string;
}

export const AILMENT_DEFS: Record<VillagerAilmentKind, AilmentDef> = {
  wounded: {
    id: 'wounded',
    name: 'Battle Wounds',
    severity: 1,
    minMedicineTier: 1,
    hpDrainPerSec: 0.45,
    progressPerSec: 0.45,
    moveSpeedMult: 0.7,
    workSpeedMult: 0.65,
    contagious: false,
    contagionRadius: 0,
    contagionChance: 0,
    summary: 'Deep combat injuries from defending camp. Needs a Herbal Poultice or Healer triage.',
  },
  highland_fever: {
    id: 'highland_fever',
    name: 'Highland Fever',
    severity: 1,
    minMedicineTier: 1,
    hpDrainPerSec: 0.35,
    progressPerSec: 0.55,
    moveSpeedMult: 0.65,
    workSpeedMult: 0.6,
    contagious: true,
    contagionRadius: 2.4,
    contagionChance: 0.08,
    summary: 'Sweating woodland fever that spreads to close neighbors. Treat with Herbal Poultice.',
  },
  winter_chills: {
    id: 'winter_chills',
    name: 'Highland Chills',
    severity: 2,
    minMedicineTier: 2,
    hpDrainPerSec: 0.5,
    progressPerSec: 0.7,
    moveSpeedMult: 0.6,
    workSpeedMult: 0.55,
    contagious: true,
    contagionRadius: 2.5,
    contagionChance: 0.1,
    summary: 'Severe chest chill brought on by rain or frost. Needs an Apothecary Healing Salve.',
  },
  highland_plague: {
    id: 'highland_plague',
    name: 'Highland Blight',
    severity: 3,
    minMedicineTier: 3,
    hpDrainPerSec: 0.65,
    progressPerSec: 0.85,
    moveSpeedMult: 0.55,
    workSpeedMult: 0.5,
    contagious: true,
    contagionRadius: 2.8,
    contagionChance: 0.14,
    summary: 'Grave wasting blight. Isolate at an Infirmary and cure with Highland Crystal Panacea!',
  },
};

export interface HealerPerks {
  readonly level: number;
  readonly rankName: string;
  readonly triageSpeedMult: number;
  readonly hpRestore: number;
  readonly progressReduction: number;
  readonly saveDoseChance: number;
  readonly extraImmunitySec: number;
  readonly canAutoBrewAtT1: boolean;
}

const HEALER_RANK_NAMES = ['Novice', 'Apprentice', 'Journeyman', 'Master'] as const;
const HEALER_XP_THRESHOLDS = [0, 30, 80, 160] as const;

/** Computes live Healer specialist perks from `roleSkills.healer` XP (`Novice → Master`). */
export function getHealerPerks(healerXp: number): HealerPerks {
  let idx = 0;
  for (let i = HEALER_XP_THRESHOLDS.length - 1; i >= 0; i--) {
    if (healerXp >= HEALER_XP_THRESHOLDS[i]) {
      idx = i;
      break;
    }
  }
  const level = idx + 1;
  const rankName = HEALER_RANK_NAMES[idx];
  const table: readonly Omit<HealerPerks, 'level' | 'rankName'>[] = [
    {
      triageSpeedMult: 1.0,
      hpRestore: 14,
      progressReduction: 24,
      saveDoseChance: 0.1,
      extraImmunitySec: 0,
      canAutoBrewAtT1: false,
    },
    {
      triageSpeedMult: 1.25,
      hpRestore: 20,
      progressReduction: 30,
      saveDoseChance: 0.2,
      extraImmunitySec: 30,
      canAutoBrewAtT1: false,
    },
    {
      triageSpeedMult: 1.5,
      hpRestore: 28,
      progressReduction: 38,
      saveDoseChance: 0.3,
      extraImmunitySec: 60,
      canAutoBrewAtT1: false,
    },
    {
      triageSpeedMult: 1.8,
      hpRestore: 38,
      progressReduction: 48,
      saveDoseChance: 0.4,
      extraImmunitySec: 90,
      canAutoBrewAtT1: true,
    },
  ];
  return { level, rankName, ...table[idx] };
}

/** Picks an outbreak ailment safely based on village size, season, weather, and progression. */
export function pickOutbreakAilment(
  residentCount: number,
  season: Season,
  weather: string,
  raidsDefended: number,
): VillagerAilmentKind | null {
  if (residentCount < 2) return null;
  const r = Math.random();
  if (residentCount >= 4 && raidsDefended >= 1 && r < 0.16) {
    return 'highland_plague';
  }
  const chilly = season === 'winter' || weather === 'snow' || weather === 'rain';
  if (residentCount >= 3 && r < (chilly ? 0.65 : 0.32)) {
    return 'winter_chills';
  }
  return 'highland_fever';
}

/**
 * Picks the best available medicine for a given ailment severity:
 * prefers the lowest tier that cleanly cures (`medicineTier >= severity`) so Healers don't
 * waste rare Crystal Panaceas on mild fevers; otherwise falls back to the strongest lower tier.
 */
export function pickBestMedicineForAilment(
  severity: 1 | 2 | 3,
  available: Partial<Record<ItemId, number>>,
): ItemId | null {
  // Ascending tiers for exact cure
  const ascending = [...MEDICINE_ITEM_IDS].reverse();
  for (const id of ascending) {
    const qty = available[id] ?? 0;
    const tier = getItemDef(id).medicineTier ?? 0;
    if (qty > 0 && tier >= severity) return id;
  }
  // Descending fallback (strongest available palliative)
  for (const id of MEDICINE_ITEM_IDS) {
    if ((available[id] ?? 0) > 0) return id;
  }
  return null;
}
