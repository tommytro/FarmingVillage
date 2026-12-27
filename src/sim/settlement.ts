import { BUILDING_DEFS, isDefenseBuilding, type BuildingManager } from './buildings';
import type { DiplomacyManager } from './diplomacy';
import type { VillagerManager } from './villagers';

/**
 * Pure TypeScript Village-to-City Settlement Tier Progression (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * Progression: Camp -> Highland Hamlet -> Frontier Village -> Market Town -> Highland City
 * Unlocks expanding Town Boundary radii, bonus housing beds, faster villager work,
 * better city barter discounts, and more frequent trade caravans.
 */

export type SettlementTierId = 'camp' | 'hamlet' | 'village' | 'town' | 'city';

export interface SettlementMetrics {
  readonly completedBuildings: number;
  readonly houses: number;
  readonly residents: number;
  readonly workstations: number;
  readonly hasForge: boolean;
  readonly hasInfirmary: boolean;
  readonly hasGranary: boolean;
  readonly defenses: number;
  readonly heavyDefenses: number; // watchtower + ballista_tower
  readonly pavedRoads: number;
  readonly friendlyOrAlliedCities: number;
  readonly alliedCities: number;
}

export interface SettlementRequirementCheck {
  readonly label: string;
  readonly current: number;
  readonly target: number;
  readonly met: boolean;
}

export interface SettlementTierDef {
  readonly id: SettlementTierId;
  readonly rank: number;
  readonly name: string;
  readonly townBoundaryRadius: number;
  readonly bonusBeds: number;
  readonly workSpeedMult: number;
  readonly tradeDiscountBonus: number;
  readonly caravanIntervalMult: number;
  readonly perks: readonly string[];
  readonly evaluateRequirements: (m: SettlementMetrics) => SettlementRequirementCheck[];
}

export const SETTLEMENT_TIERS: readonly SettlementTierDef[] = [
  {
    id: 'camp',
    rank: 0,
    name: 'Forest Camp',
    townBoundaryRadius: 15,
    bonusBeds: 0,
    workSpeedMult: 1.0,
    tradeDiscountBonus: 0,
    caravanIntervalMult: 1.0,
    perks: ['Starter Town Boundary (15 tiles)', 'Standard villager & caravan rates'],
    evaluateRequirements: () => [],
  },
  {
    id: 'hamlet',
    rank: 1,
    name: 'Highland Hamlet',
    townBoundaryRadius: 19,
    bonusBeds: 1,
    workSpeedMult: 1.0,
    tradeDiscountBonus: 0.05,
    caravanIntervalMult: 0.92,
    perks: [
      'Town Boundary expands to 19 tiles',
      '+1 Bonus Villager Bed',
      '-5% City Barter Costs & faster caravans',
    ],
    evaluateRequirements: (m) => [
      { label: 'Small House', current: m.houses, target: 1, met: m.houses >= 1 },
      { label: 'Resident', current: m.residents, target: 1, met: m.residents >= 1 },
      { label: 'Workstation', current: m.workstations, target: 1, met: m.workstations >= 1 },
      { label: 'Buildings', current: m.completedBuildings, target: 2, met: m.completedBuildings >= 2 },
    ],
  },
  {
    id: 'village',
    rank: 2,
    name: 'Frontier Village',
    townBoundaryRadius: 24,
    bonusBeds: 2,
    workSpeedMult: 1.08,
    tradeDiscountBonus: 0.1,
    caravanIntervalMult: 0.82,
    perks: [
      'Town Boundary expands to 24 tiles',
      '+2 Bonus Beds & +8% Villager Work Speed',
      '-10% City Barter Costs & +18% caravan cadence',
    ],
    evaluateRequirements: (m) => [
      { label: 'Small Houses', current: m.houses, target: 2, met: m.houses >= 2 },
      { label: 'Residents', current: m.residents, target: 3, met: m.residents >= 3 },
      {
        label: 'Forge or Granary',
        current: m.hasForge || m.hasGranary ? 1 : 0,
        target: 1,
        met: m.hasForge || m.hasGranary,
      },
      { label: 'Defenses', current: m.defenses, target: 2, met: m.defenses >= 2 },
      { label: 'Paved Roads', current: m.pavedRoads, target: 2, met: m.pavedRoads >= 2 },
    ],
  },
  {
    id: 'town',
    rank: 3,
    name: 'Market Town',
    townBoundaryRadius: 30,
    bonusBeds: 4,
    workSpeedMult: 1.15,
    tradeDiscountBonus: 0.15,
    caravanIntervalMult: 0.75,
    perks: [
      'Town Boundary expands to 30 tiles',
      '+4 Bonus Beds & +15% Villager Work Speed',
      '-15% City Barter Costs & +25% caravan cadence',
    ],
    evaluateRequirements: (m) => [
      { label: 'Small Houses', current: m.houses, target: 4, met: m.houses >= 4 },
      { label: 'Residents', current: m.residents, target: 5, met: m.residents >= 5 },
      { label: 'Blacksmith Forge', current: m.hasForge ? 1 : 0, target: 1, met: m.hasForge },
      { label: 'Village Granary', current: m.hasGranary ? 1 : 0, target: 1, met: m.hasGranary },
      { label: 'Defenses', current: m.defenses, target: 6, met: m.defenses >= 6 },
      { label: 'Paved Roads', current: m.pavedRoads, target: 6, met: m.pavedRoads >= 6 },
      {
        label: 'Friendly City',
        current: m.friendlyOrAlliedCities,
        target: 1,
        met: m.friendlyOrAlliedCities >= 1,
      },
    ],
  },
  {
    id: 'city',
    rank: 4,
    name: 'Highland City',
    townBoundaryRadius: 38,
    bonusBeds: 6,
    workSpeedMult: 1.25,
    tradeDiscountBonus: 0.2,
    caravanIntervalMult: 0.68,
    perks: [
      'Town Boundary expands to 38 tiles',
      '+6 Bonus Beds & +25% Villager Work Speed',
      '-20% City Barter Costs & +32% caravan cadence',
    ],
    evaluateRequirements: (m) => [
      { label: 'Small Houses', current: m.houses, target: 6, met: m.houses >= 6 },
      { label: 'Residents', current: m.residents, target: 8, met: m.residents >= 8 },
      { label: 'Blacksmith Forge', current: m.hasForge ? 1 : 0, target: 1, met: m.hasForge },
      { label: 'Village Granary', current: m.hasGranary ? 1 : 0, target: 1, met: m.hasGranary },
      { label: 'Defenses', current: m.defenses, target: 10, met: m.defenses >= 10 },
      { label: 'Towers / Ballistas', current: m.heavyDefenses, target: 2, met: m.heavyDefenses >= 2 },
      { label: 'Paved Roads', current: m.pavedRoads, target: 10, met: m.pavedRoads >= 10 },
      { label: 'Allied Cities', current: m.alliedCities, target: 2, met: m.alliedCities >= 2 },
    ],
  },
];

export interface SettlementSnapshot {
  readonly tier: SettlementTierDef;
  readonly nextTier: SettlementTierDef | null;
  readonly metrics: SettlementMetrics;
  readonly nextRequirements: readonly SettlementRequirementCheck[];
  readonly townBoundaryRadius: number;
  readonly bonusBeds: number;
  readonly workSpeedMult: number;
  readonly tradeDiscountBonus: number;
  readonly caravanIntervalMult: number;
}

export function evaluateSettlementProgress(
  buildings: BuildingManager,
  villagers: VillagerManager,
  diplomacy: DiplomacyManager,
): SettlementSnapshot {
  let completedBuildings = 0;
  let houses = 0;
  let workstations = 0;
  let hasForge = false;
  let hasInfirmary = false;
  let hasGranary = false;
  let defenses = 0;
  let heavyDefenses = 0;
  let pavedRoads = 0;

  for (const b of buildings.getAll()) {
    if (b.tier < 1 || b.state === 'building' || b.state === 'supplying') continue;
    if (b.defId === 'paved_road') {
      if (b.state === 'active') pavedRoads++;
      continue;
    }
    completedBuildings++;
    if (BUILDING_DEFS[b.defId].category === 'housing') houses++;
    if (b.defId === 'workbench' || b.defId === 'blacksmith_forge' || b.defId === 'infirmary') workstations++;
    if (b.defId === 'blacksmith_forge') hasForge = true;
    if (b.defId === 'infirmary') hasInfirmary = true;
    if (b.defId === 'granary') hasGranary = true;
    if (isDefenseBuilding(b.defId)) {
      defenses++;
      if (b.defId === 'watchtower' || b.defId === 'ballista_tower') heavyDefenses++;
    }
  }

  const residents = villagers.getResidents().length;
  let friendlyOrAlliedCities = 0;
  let alliedCities = 0;
  for (const c of diplomacy.getCitySpecs()) {
    const stance = diplomacy.getStance(c.id);
    if (stance === 'allied') {
      alliedCities++;
      friendlyOrAlliedCities++;
    } else if (stance === 'friendly') {
      friendlyOrAlliedCities++;
    }
  }

  const metrics: SettlementMetrics = {
    completedBuildings,
    houses,
    residents,
    workstations,
    hasForge,
    hasInfirmary,
    hasGranary,
    defenses,
    heavyDefenses,
    pavedRoads,
    friendlyOrAlliedCities,
    alliedCities,
  };

  let tier: SettlementTierDef = SETTLEMENT_TIERS[0];
  for (let i = 1; i < SETTLEMENT_TIERS.length; i++) {
    const cand = SETTLEMENT_TIERS[i];
    const reqs = cand.evaluateRequirements(metrics);
    if (reqs.every((r) => r.met)) {
      tier = cand;
    } else {
      break;
    }
  }

  const nextTier = tier.rank + 1 < SETTLEMENT_TIERS.length ? SETTLEMENT_TIERS[tier.rank + 1] : null;
  const nextRequirements = nextTier ? nextTier.evaluateRequirements(metrics) : [];

  return {
    tier,
    nextTier,
    metrics,
    nextRequirements,
    townBoundaryRadius: tier.townBoundaryRadius,
    bonusBeds: tier.bonusBeds,
    workSpeedMult: tier.workSpeedMult,
    tradeDiscountBonus: tier.tradeDiscountBonus,
    caravanIntervalMult: tier.caravanIntervalMult,
  };
}
