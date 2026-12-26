/**
 * Pure TypeScript Player Skill Tree Catalog & Bonus Computation (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 *
 * 3 Branches × 3 Tiers (9 skills total):
 *  - Warrior (`combat`): Blade Mastery -> Iron Skin -> Duelist's Stride
 *  - Pioneer (`gathering`): Woodsman's Grip -> Master Mason -> Green Harvest
 *  - Steward (`leadership`): Camp Vitality -> Keen Negotiator -> Rally Captain
 */

export type SkillBranchId = 'combat' | 'gathering' | 'leadership';
export type SkillId =
  | 'blade_mastery'
  | 'iron_skin'
  | 'duelist_stride'
  | 'woodsman_grip'
  | 'master_mason'
  | 'green_harvest'
  | 'camp_vitality'
  | 'keen_negotiator'
  | 'rally_captain';

export interface SkillBranchDef {
  readonly id: SkillBranchId;
  readonly name: string;
  readonly subtitle: string;
  readonly accentHex: string;
}

export interface SkillNodeDef {
  readonly id: SkillId;
  readonly branch: SkillBranchId;
  readonly tier: 1 | 2 | 3;
  readonly name: string;
  readonly maxRank: number;
  readonly prereqId?: SkillId;
  readonly summary: string;
  readonly perRankLabel: string;
}

export interface PlayerSkillBonuses {
  bonusMeleeAttack: number;
  bonusMaxHp: number;
  damageReductionPct: number;
  moveSpeedMult: number;
  parryCritBonus: number;
  bonusGatherPower: number;
  bonusBuildPower: number;
  bonusHarvestProduce: number;
  foodHealMult: number;
  xpGainMult: number;
  tradeDiscountBonus: number;
  villagerWorkSpeedMult: number;
  towerDamageMult: number;
}

export const SKILL_BRANCHES: readonly SkillBranchDef[] = [
  {
    id: 'combat',
    name: 'Warrior',
    subtitle: 'Melee Power, Toughness & Parry',
    accentHex: '#C24A44',
  },
  {
    id: 'gathering',
    name: 'Pioneer',
    subtitle: 'Gathering, Building & Harvests',
    accentHex: '#72A44C',
  },
  {
    id: 'leadership',
    name: 'Steward',
    subtitle: 'Vitality, Trade & Town Defense',
    accentHex: '#4678A8',
  },
];

export const SKILL_TREE: readonly SkillNodeDef[] = [
  // Warrior (Combat)
  {
    id: 'blade_mastery',
    branch: 'combat',
    tier: 1,
    name: 'Blade Mastery',
    maxRank: 3,
    summary: 'Sharpens your strikes with every melee weapon.',
    perRankLabel: '+3 Melee Attack / rank',
  },
  {
    id: 'iron_skin',
    branch: 'combat',
    tier: 2,
    name: 'Iron Skin',
    maxRank: 3,
    prereqId: 'blade_mastery',
    summary: 'Hardens your vitality and shrugs off glancing blows.',
    perRankLabel: '+20 Max HP & +6% Damage Reduction / rank',
  },
  {
    id: 'duelist_stride',
    branch: 'combat',
    tier: 3,
    name: "Duelist's Stride",
    maxRank: 2,
    prereqId: 'iron_skin',
    summary: 'Swift footwork and devastating ripostes after parrying.',
    perRankLabel: '+12% Move Speed & +0.25× Parry Crit / rank',
  },

  // Pioneer (Gathering & Building)
  {
    id: 'woodsman_grip',
    branch: 'gathering',
    tier: 1,
    name: "Woodsman's Grip",
    maxRank: 3,
    summary: 'Heavy swings chop timber and crack boulders faster.',
    perRankLabel: '+1 Axe & Pickaxe Power / rank',
  },
  {
    id: 'master_mason',
    branch: 'gathering',
    tier: 2,
    name: 'Master Mason',
    maxRank: 3,
    prereqId: 'woodsman_grip',
    summary: 'Raise cottages, walls, and repairs in fewer hammer hits.',
    perRankLabel: '+1 Hammer Build/Repair Power / rank',
  },
  {
    id: 'green_harvest',
    branch: 'gathering',
    tier: 3,
    name: 'Green Harvest',
    maxRank: 2,
    prereqId: 'master_mason',
    summary: 'Richer crop harvests and heartier cooked meals.',
    perRankLabel: '+1 Harvest Produce & +25% Food Healing / rank',
  },

  // Steward (Vitality, Trade & Leadership)
  {
    id: 'camp_vitality',
    branch: 'leadership',
    tier: 1,
    name: 'Camp Vitality',
    maxRank: 3,
    summary: 'Learn faster from battle and recover more from rations.',
    perRankLabel: '+20% Food Healing & +15% Combat XP / rank',
  },
  {
    id: 'keen_negotiator',
    branch: 'leadership',
    tier: 2,
    name: 'Keen Negotiator',
    maxRank: 2,
    prereqId: 'camp_vitality',
    summary: 'Strike sharper barter bargains with neighboring cities.',
    perRankLabel: '+10% City Barter Discount / rank',
  },
  {
    id: 'rally_captain',
    branch: 'leadership',
    tier: 3,
    name: 'Rally Captain',
    maxRank: 2,
    prereqId: 'keen_negotiator',
    summary: 'Inspire faster villagers and deadlier fortification fire.',
    perRankLabel: '+15% Villager Work Speed & +15% Tower/Ballista Dmg / rank',
  },
];

const SKILL_MAP = new Map<SkillId, SkillNodeDef>(SKILL_TREE.map((s) => [s.id, s]));

export function isSkillId(id: string): id is SkillId {
  return SKILL_MAP.has(id as SkillId);
}

export function getSkillDef(id: SkillId): SkillNodeDef {
  return SKILL_MAP.get(id)!;
}

export function canUnlockSkill(
  id: SkillId,
  ranks: Partial<Record<SkillId, number>>,
  skillPoints: number,
): { ok: boolean; reason?: string } {
  const def = SKILL_MAP.get(id);
  if (!def) return { ok: false, reason: 'Unknown skill.' };
  const curRank = Math.max(0, Math.floor(ranks[id] ?? 0));
  if (curRank >= def.maxRank) {
    return { ok: false, reason: 'Already at max rank.' };
  }
  if (def.prereqId) {
    const prereqRank = Math.max(0, Math.floor(ranks[def.prereqId] ?? 0));
    if (prereqRank < 1) {
      const pName = SKILL_MAP.get(def.prereqId)?.name ?? def.prereqId;
      return { ok: false, reason: `Requires ${pName} (Rank 1)` };
    }
  }
  if (skillPoints < 1) {
    return { ok: false, reason: 'Need 1 Skill Point (SP)' };
  }
  return { ok: true };
}

export function computePlayerSkillBonuses(ranks: Partial<Record<SkillId, number>>): PlayerSkillBonuses {
  const r = (id: SkillId) => Math.max(0, Math.floor(ranks[id] ?? 0));
  const blade = r('blade_mastery');
  const ironSkin = r('iron_skin');
  const duelist = r('duelist_stride');
  const woodsman = r('woodsman_grip');
  const mason = r('master_mason');
  const harvest = r('green_harvest');
  const vitality = r('camp_vitality');
  const negotiator = r('keen_negotiator');
  const rally = r('rally_captain');

  return {
    bonusMeleeAttack: blade * 3,
    bonusMaxHp: ironSkin * 20,
    damageReductionPct: Math.min(45, ironSkin * 6),
    moveSpeedMult: 1 + duelist * 0.12,
    parryCritBonus: duelist * 0.25,
    bonusGatherPower: woodsman,
    bonusBuildPower: mason,
    bonusHarvestProduce: harvest,
    foodHealMult: 1 + vitality * 0.2 + harvest * 0.25,
    xpGainMult: 1 + vitality * 0.15,
    tradeDiscountBonus: negotiator * 0.1,
    villagerWorkSpeedMult: 1 + rally * 0.15,
    towerDamageMult: 1 + rally * 0.15,
  };
}
