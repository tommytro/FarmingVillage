import type { FacingDir } from '../art/playerSprites';
import type { Season } from '../engine/palette';
import {
  BUILDING_DEFS,
  getActiveInfirmaryBuildings,
  getActiveMarketBuildings,
  getBuildingBedInfo,
  getDockChestId,
  getInfirmaryChestId,
  getInfirmaryStats,
  getMarketChestId,
  type BuildingInstance,
  type BuildingManager,
} from './buildings';
import type { DiplomacyManager, EscortVillagerInfo } from './diplomacy';
import type { EnemyInstance, EnemyManager } from './enemies';
import type { NavPathOptions } from './pathfinding';
import { getCropStage, type FarmManager } from './farming';
import {
  CHILD_MENTORSHIP_XP_AMOUNT,
  CHILD_MENTORSHIP_XP_INTERVAL_SEC,
  createDefaultPlayerFamilyState,
  getPlayerChildDialogue,
  getSpouseDialogue,
  HEARTH_BLESSING_DURATION_SEC,
  isPlayerSpouseId,
  LOCAL_PLAYER_SPOUSE_ID,
  pickSpouseCarePackage,
  PLAYER_CHILD_COOLDOWN_SEC,
  PLAYER_MARRIAGE_MIN_FRIENDSHIP,
  sanitizeChildName,
  SPOUSE_GIFT_COOLDOWN_SEC,
  type ChildMentorshipFocus,
  type PlayerFamilySaveState,
} from './family';
import { rollFishSpecies } from './fishing';
import {
  AILMENT_DEFS,
  getHealerPerks,
  pickBestMedicineForAilment,
  pickOutbreakAilment,
  type VillagerAilmentKind,
  type VillagerAilmentState,
} from './health';
import { getItemDef, isMedicineItem, isVillagerArmor, isVillagerWeapon, MEDICINE_ITEM_IDS, type ItemId } from './items';
import { LIVESTOCK_DEFS, type LivestockManager } from './livestock';
import type { StorageManager } from './storage';
import { TOWN_CENTER_TX, TOWN_CENTER_TY } from './storage';

/**
 * Pure TypeScript Authoritative Villager, Town Task Board & Social Simulation (`src/sim/`).
 * Zero PixiJS or DOM dependencies so solo play, 2-4 co-op, and dedicated friend servers share one source of truth!
 *
 * Confirmed Design Pillars:
 *  - Housing + Outer-World Rescues: Each completed Small House adds 2 beds that attract wandering travelers,
 *    PLUS players can rescue unique-trait captives in the wild (starting with Elara at the NE Bandit Scout Camp).
 *  - Town Task Board (`HIGH` / `NORMAL` / `OFF` priorities) across Haul & Build, Farm & Water, Woodcut & Gather, Village Guard.
 *  - Natural Traits + Learn-by-Doing Role XP (`Novice → Apprentice → Journeyman → Master`).
 *  - Male & Female Adult villagers with Talk (`E`), Gift Items, Friendship Hearts (`0–5 ♥`), and full Save/Load.
 */

export type VillagerGender = 'female' | 'male';
export type VillagerLifeStage = 'baby' | 'child' | 'teenager' | 'adult';
export type VillagerTraitId = 'sturdy_mason' | 'green_thumb' | 'keen_forester' | 'gentle_hands' | 'stalwart_heart';
export type TownTaskCategory = 'build' | 'heal' | 'farm' | 'livestock' | 'trade' | 'fish' | 'gather' | 'mine' | 'scout' | 'guard';
export type VillagerRoleId = Exclude<TownTaskCategory, 'heal'> | 'healer';
export type VillagerDuty = 'civilian' | 'scout' | 'healer' | 'rancher' | 'trader' | 'fisher' | 'guard' | 'soldier';
export type TaskPriority = 'high' | 'normal' | 'off';
export type VillagerStatus = 'captive' | 'visiting' | 'resident';

export const VILLAGER_BASE_MAX_HP = 100;

export interface VillagerEquipment {
  weapon: ItemId | null;
  armor: ItemId | null;
}

export interface VillagerCombatStats {
  readonly baseMaxHp: number;
  readonly traitBonusMaxHp: number;
  readonly xpBonusMaxHp: number;
  readonly equipmentBonusMaxHp: number;
  readonly maxHp: number;
  readonly defense: number;
  readonly attackDamage: number;
}

export function getVillagerCombatStats(
  v: Pick<VillagerRecord, 'equipment' | 'roleSkills' | 'trait'>,
): VillagerCombatStats {
  const armorId = v.equipment.armor;
  const weaponId = v.equipment.weapon;
  const armorDef = armorId && isVillagerArmor(armorId) ? getItemDef(armorId) : undefined;
  const weaponDef = weaponId && isVillagerWeapon(weaponId) ? getItemDef(weaponId) : undefined;
  const traitBonusMaxHp = VILLAGER_TRAITS[v.trait].bonusMaxHp;
  const guardRank = getRoleLevel(v.roleSkills.guard).level;
  const xpBonusMaxHp = (guardRank - 1) * 10;
  const equipmentBonusMaxHp = armorDef?.bonusMaxHp ?? 0;
  const defense = Math.max(0, Math.min(75, armorDef?.defense ?? 0));
  const attackDamage = Math.round(
    4 + (weaponDef?.attackPower ?? 0) + guardRank * 2 + (v.trait === 'stalwart_heart' ? 3 : 0),
  );
  return {
    baseMaxHp: VILLAGER_BASE_MAX_HP,
    traitBonusMaxHp,
    xpBonusMaxHp,
    equipmentBonusMaxHp,
    maxHp: VILLAGER_BASE_MAX_HP + traitBonusMaxHp + xpBonusMaxHp + equipmentBonusMaxHp,
    defense,
    attackDamage,
  };
}

export interface VillagerDutyDef {
  readonly id: VillagerDuty;
  readonly label: string;
  readonly description: string;
}

export const VILLAGER_DUTY_META: Record<VillagerDuty, VillagerDutyDef> = {
  civilian: {
    id: 'civilian',
    label: 'Civilian',
    description: 'Works Town Task Board chores (Build, Farm, Livestock, Gather, Mine). Stats come from traits, experience & equipped gear.',
  },
  scout: {
    id: 'scout',
    label: 'Scout',
    description: 'Explores uncharted Fog of War along frontier highways, revealing landmarks, caves & neighboring cities for trade.',
  },
  healer: {
    id: 'healer',
    label: 'Healer',
    description: 'Tends sick & wounded residents from the Infirmary, administers medicines, stabilizes patients & auto-brews poultices at T2/Master.',
  },
  rancher: {
    id: 'rancher',
    label: 'Rancher',
    description: 'Prioritizes caring for livestock: collects eggs/wool/milk, feeds hungry herds from Town Storage & grooms animals.',
  },
  trader: {
    id: 'trader',
    label: 'Trader',
    description: 'Stocks the Market Chest from Town Chests, loads Trade Carts & leads/pushes caravans to fulfill city requests.',
  },
  fisher: {
    id: 'fisher',
    label: 'Fisher',
    description: 'Fishes from built Lake Docks & shorelines (catching Salmon & Pike on Harbor Piers) and hauls fish into Town Storage.',
  },
  guard: {
    id: 'guard',
    label: 'Guard',
    description: 'Patrols Guard Posts & mans Watchtowers (+60% arrow rate, 18 dmg). Stats come from traits, experience & equipped gear.',
  },
  soldier: {
    id: 'soldier',
    label: 'Soldier',
    description: 'Mans Heavy Ballistas (+45% reload) & holds the front line. Stats come from traits, experience & equipped gear.',
  },
};

export type VillagerActivityKind =
  | 'captive'
  | 'visiting'
  | 'idle'
  | 'haul_pickup'
  | 'haul_deliver'
  | 'build_hammer'
  | 'farm_water'
  | 'farm_harvest'
  | 'livestock_collect'
  | 'livestock_feed'
  | 'livestock_tend'
  | 'market_stock_pickup'
  | 'market_stock_deliver'
  | 'fish_travel'
  | 'fish_cast'
  | 'fish_return'
  | 'trade_fetch_cart'
  | 'trade_hitch_animals'
  | 'trade_load_cart'
  | 'trade_caravan'
  | 'trade_escort'
  | 'gather_work'
  | 'gather_return'
  | 'scout_explore'
  | 'scout_return'
  | 'cave_travel_to'
  | 'cave_mine_inside'
  | 'cave_return'
  | 'heal_fetch_meds'
  | 'heal_treat_patient'
  | 'heal_brew_meds'
  | 'seek_infirmary'
  | 'spouse_follow'
  | 'guard_fight';

export interface VillagerTraitDef {
  readonly id: VillagerTraitId;
  readonly name: string;
  readonly description: string;
  readonly bonusRole: VillagerRoleId;
  readonly workSpeedMultiplier: number;
  readonly bonusMaxHp: number;
}

export const VILLAGER_TRAITS: Record<VillagerTraitId, VillagerTraitDef> = {
  sturdy_mason: {
    id: 'sturdy_mason',
    name: 'Sturdy Mason',
    description: '+50% Haul & Build speed; swings a heavy hammer on village construction.',
    bonusRole: 'build',
    workSpeedMultiplier: 1.5,
    bonusMaxHp: 10,
  },
  green_thumb: {
    id: 'green_thumb',
    name: 'Green Thumb',
    description: '+50% Farm & Water speed; keeps Highland crops lush and harvested.',
    bonusRole: 'farm',
    workSpeedMultiplier: 1.5,
    bonusMaxHp: 0,
  },
  keen_forester: {
    id: 'keen_forester',
    name: 'Keen Forester',
    description: '+50% Woodcut & Gather speed; brings timber and berries back to storage.',
    bonusRole: 'gather',
    workSpeedMultiplier: 1.5,
    bonusMaxHp: 5,
  },
  gentle_hands: {
    id: 'gentle_hands',
    name: 'Gentle Hands',
    description: 'Natural Rancher & Healer affinity (+50% Livestock care & self-recovery).',
    bonusRole: 'healer',
    workSpeedMultiplier: 1.5,
    bonusMaxHp: 10,
  },
  stalwart_heart: {
    id: 'stalwart_heart',
    name: 'Stalwart Heart',
    description: '+25 Max HP & stronger Village Guard strikes against raiders and beasts.',
    bonusRole: 'guard',
    workSpeedMultiplier: 1.4,
    bonusMaxHp: 25,
  },
};

export interface TownTaskMeta {
  readonly id: TownTaskCategory;
  readonly name: string;
  readonly shortName: string;
  readonly description: string;
}

export const TOWN_TASK_LIST: readonly TownTaskMeta[] = [
  {
    id: 'build',
    name: 'Haul & Build',
    shortName: 'Build',
    description: 'Haul materials from Town Chests to staked plans & hammer active scaffolding.',
  },
  {
    id: 'heal',
    name: 'Tend Sick & Wounded',
    shortName: 'Heal',
    description: 'Fetch herbal medicines from Infirmary/Town Storage to cure sick or wounded neighbors.',
  },
  {
    id: 'farm',
    name: 'Farm & Water',
    shortName: 'Farm',
    description: 'Water dry farmland plots & harvest ripe crops into Town Storage Chests.',
  },
  {
    id: 'livestock',
    name: 'Tend Livestock',
    shortName: 'Herd',
    description: 'Collect eggs/wool/milk into Town Chests, feed hungry animals & groom herds.',
  },
  {
    id: 'trade',
    name: 'Market & Trade',
    shortName: 'Trade',
    description: 'Haul surplus into your Market Chest, load built Trade Carts & lead/push caravans to fulfill City Requests.',
  },
  {
    id: 'fish',
    name: 'Lake Fishing',
    shortName: 'Fish',
    description: 'Fish from built Lake Docks & nearby shorelines and haul fresh Trout, Perch, Salmon & Pike into storage.',
  },
  {
    id: 'gather',
    name: 'Woodcut & Gather',
    shortName: 'Gather',
    description: 'Gather timber logs & wild berries along the clearing rim into Town Chests.',
  },
  {
    id: 'mine',
    name: 'Cave Mining',
    shortName: 'Mine',
    description: 'Travel to claimed Permanent Cave Ore Seams, mine rare ores, and haul them back to Town Chests.',
  },
  {
    id: 'scout',
    name: 'Frontier Scouting',
    shortName: 'Scout',
    description: 'Explore uncharted Fog of War to uncover caves, lakes & neighboring cities so trade routes can open.',
  },
  {
    id: 'guard',
    name: 'Village Guard',
    shortName: 'Guard',
    description: 'Intercept wild beasts or bandits approaching camp and fight alongside you.',
  },
];

export const ROLE_RANK_NAMES = ['Novice', 'Apprentice', 'Journeyman', 'Master'] as const;
export const ROLE_XP_THRESHOLDS = [0, 30, 80, 160] as const;

export interface ScoutPerks {
  level: number;
  rankName: string;
  speedMult: number;
  visionRadius: number;
}

/** Computes live Town Scout perks from `roleSkills.scout` XP (`Novice → Master`). */
export function getScoutPerks(scoutXp: number): ScoutPerks {
  const { level, rankName } = getRoleLevel(scoutXp);
  const rankBonus = Math.max(0, Math.min(3, level - 1));
  return {
    level,
    rankName,
    speedMult: 1.08 + rankBonus * 0.08,
    visionRadius: 6.8 + rankBonus * 1.2,
  };
}

export interface TraderPerks {
  level: number;
  rankName: string;
  handPushCapacity: number;
  loadSpeedMult: number;
  negotiationBonus: number;
  speedBonus: number;
  bonusStanding: number;
}

/** Computes live Trader skill perks from `roleSkills.trade` XP (`Novice → Master`). */
export function getTraderPerks(tradeXp: number): TraderPerks {
  const { level, rankName } = getRoleLevel(tradeXp);
  const rankBonus = Math.max(0, Math.min(3, level - 1));
  return {
    level,
    rankName,
    handPushCapacity: 10 + rankBonus * 2,
    loadSpeedMult: 1 + rankBonus * 0.25,
    negotiationBonus: Math.round(rankBonus * 5) / 100,
    speedBonus: Math.round(rankBonus * 6) / 100,
    bonusStanding: rankBonus,
  };
}

export function getRoleLevel(xp: number): { level: number; rankName: string; nextXp: number | null } {
  let idx = 0;
  for (let i = ROLE_XP_THRESHOLDS.length - 1; i >= 0; i--) {
    if (xp >= ROLE_XP_THRESHOLDS[i]) {
      idx = i;
      break;
    }
  }
  return {
    level: idx + 1,
    rankName: ROLE_RANK_NAMES[idx],
    nextXp: idx + 1 < ROLE_XP_THRESHOLDS.length ? ROLE_XP_THRESHOLDS[idx + 1] : null,
  };
}

export function getFriendshipHearts(friendship: number): number {
  return Math.max(0, Math.min(5, Math.floor(friendship / 20)));
}

export interface VillagerRoleSkills {
  build: number;
  farm: number;
  livestock: number;
  trade: number;
  fish: number;
  gather: number;
  mine: number;
  scout: number;
  guard: number;
  healer: number;
}

export interface ClaimedCaveSeam {
  readonly caveId: string;
  readonly caveName: string;
  readonly entranceTx: number;
  readonly entranceTy: number;
  readonly seamTx: number;
  readonly seamTy: number;
  readonly oreItemId: ItemId;
  readonly oreLabel: string;
}

export interface VillagerCarryStack {
  itemId: ItemId;
  count: number;
}

export interface VillagerRecord {
  readonly id: string;
  name: string;
  gender: VillagerGender;
  lifeStage: VillagerLifeStage;
  trait: VillagerTraitId;
  status: VillagerStatus;
  homeBuildingId: string | null;
  tx: number;
  ty: number;
  facing: FacingDir;
  hp: number;
  maxHp: number;
  friendship: number; // 0..100 (20 pts per heart -> 0..5 hearts)
  giftsReceived: number;
  rescuedFromWild: boolean;
  /** Subtle Clear-Sky Highland 40 tunic tint hex so individuals are visually distinct */
  tintHex: number;
  roleSkills: VillagerRoleSkills;
  duty: VillagerDuty;
  equipment: VillagerEquipment;
  spouseId: string | null;
  parentIds?: [string, string];
  mentorshipFocus?: ChildMentorshipFocus | null;
  ageSec: number;
  familyCooldownSec: number;
  ailment: VillagerAilmentState | null;
  immunityTimerSec: number;
  // Transient runtime AI fields
  mentorshipTimerSec: number;
  scoutRevealTimerSec?: number;
  scoutLegCount?: number;
  activity: VillagerActivityKind;
  taskLabel: string;
  targetTx: number;
  targetTy: number;
  targetBuildingId: string | null;
  assignedDefenseId: string | null;
  targetChestId: string | null;
  targetPlotKey: string | null;
  targetAnimalId: string | null;
  targetPatientId: string | null;
  targetEnemyId: string | null;
  targetCaveId: string | null;
  inCaveId: string | null;
  caveTx: number;
  caveTy: number;
  activeTradeOrderId: string | null;
  activeCaravanId: string | null;
  carryItem: VillagerCarryStack | null;
  workTimer: number;
  idleTimer: number;
  walkPhase: number;
  hitFlashTimer: number;
  attackCooldown: number;
  // Transient A* navigation state
  navPath: Array<{ tx: number; ty: number }> | null;
  navGoalTx: number;
  navGoalTy: number;
  navVersion: number;
  navAgeSec: number;
  stuckTimerSec: number;
  lastCheckTx: number;
  lastCheckTy: number;
  steerSide: number;
  /** Temporary Allied Vanguard reinforcements (excluded from housing beds & saves) */
  temporaryAllyTimer?: number;
}

export interface VillagerSaveRecord {
  id: string;
  name: string;
  gender: VillagerGender;
  lifeStage: VillagerLifeStage;
  trait: VillagerTraitId;
  status: VillagerStatus;
  homeBuildingId: string | null;
  tx: number;
  ty: number;
  facing: FacingDir;
  hp: number;
  maxHp: number;
  friendship: number;
  giftsReceived: number;
  rescuedFromWild: boolean;
  tintHex: number;
  roleSkills: VillagerRoleSkills;
  duty?: VillagerDuty;
  equipment?: VillagerEquipment;
  spouseId?: string | null;
  parentIds?: [string, string];
  mentorshipFocus?: ChildMentorshipFocus | null;
  ageSec?: number;
  ailment?: VillagerAilmentState | null;
  immunityTimerSec?: number;
}

export interface VillagersSaveState {
  villagers: VillagerSaveRecord[];
  taskPriorities: Record<TownTaskCategory, TaskPriority>;
  nextRecruitIndex: number;
  visitorArrivalTimer: number;
  sicknessTimerSec?: number;
  claimedCaveSeams?: ClaimedCaveSeam[];
  playerFamily?: PlayerFamilySaveState;
}

export interface VillagerWorldEvent {
  type:
    | 'visitor_arrived'
    | 'hauled_material'
    | 'hammer_hit'
    | 'build_complete'
    | 'building_repaired'
    | 'farm_watered'
    | 'farm_harvested'
    | 'livestock_collected'
    | 'livestock_fed'
    | 'gathered_resource'
    | 'guard_hit'
    | 'guard_kill'
    | 'villager_damaged'
    | 'villager_killed'
    | 'villager_downed'
    | 'villagers_married'
    | 'player_married'
    | 'child_born'
    | 'player_child_born'
    | 'villager_aged_up'
    | 'villager_sick'
    | 'villager_cured'
    | 'villager_died_sickness'
    | 'healer_brewed';
  villagerId: string;
  villagerName: string;
  tx: number;
  ty: number;
  message?: string;
  ailmentName?: string;
  buildingId?: string;
  itemId?: ItemId;
  count?: number;
  damage?: number;
  drops?: readonly { itemId: ItemId; count: number }[];
}

export interface VillagerRaidAlert {
  phase: 'peace' | 'warning' | 'active';
  rallyTx?: number;
  rallyTy?: number;
}

export interface VillagerSettlementPerks {
  bonusBeds?: number;
  workSpeedMult?: number;
  granaryBonusProduce?: number;
  season?: Season;
  weather?: string;
  raidsDefended?: number;
  isOnRoad?: (tx: number, ty: number) => boolean;
  playerTx?: number;
  playerTy?: number;
  playerOnOverworld?: boolean;
  findPath?: (startTx: number, startTy: number, goalTx: number, goalTy: number, opts?: NavPathOptions) => Array<{ tx: number; ty: number }>;
  hasLineOfSight?: (x0: number, y0: number, x1: number, y1: number, allowPlayerGates?: boolean) => boolean;
  getNavVersion?: () => number;
  pickUnexploredScoutTarget?: (fromTx: number, fromTy: number) => { tx: number; ty: number } | null;
  onScoutReveal?: (tx: number, ty: number, radius: number, scoutName: string) => number;
  findNearestFishingSpot?: (
    fromTx: number,
    fromTy: number,
  ) => {
    tx: number;
    ty: number;
    waterKind: 'pond' | 'lake' | 'ocean';
    onDock: boolean;
    dockTier: number;
    dockBuildingId?: string;
  } | null;
}

interface RecruitTemplate {
  readonly id: string;
  readonly name: string;
  readonly gender: VillagerGender;
  readonly trait: VillagerTraitId;
  readonly tintHex: number;
}

export const AGE_CHILD_SEC = 90;
export const AGE_TEEN_SEC = 210;
export const AGE_ADULT_SEC = 360;

export interface HousingSummary {
  totalBeds: number;
  familyHomeBeds: number;
  groupDwellingBeds: number;
  shopQuartersBeds: number;
  bonusBeds: number;
  occupiedBeds: number;
  familyHomeCount: number;
  availableFamilyHomes: number;
}

const RECRUIT_POOL: readonly RecruitTemplate[] = [
  { id: 'villager-rowan', name: 'Rowan', gender: 'male', trait: 'sturdy_mason', tintHex: 0xffffff },
  { id: 'villager-mira', name: 'Mira', gender: 'female', trait: 'green_thumb', tintHex: 0xf4f0dc },
  { id: 'villager-bram', name: 'Bram', gender: 'male', trait: 'keen_forester', tintHex: 0xe6f0de },
  { id: 'villager-tessa', name: 'Tessa', gender: 'female', trait: 'stalwart_heart', tintHex: 0xf6e6dc },
  { id: 'villager-gareth', name: 'Gareth', gender: 'male', trait: 'stalwart_heart', tintHex: 0xe4eaf4 },
  { id: 'villager-wren', name: 'Wren', gender: 'female', trait: 'sturdy_mason', tintHex: 0xf6edd4 },
  { id: 'villager-cedric', name: 'Cedric', gender: 'male', trait: 'green_thumb', tintHex: 0xecf4e2 },
  { id: 'villager-faye', name: 'Faye', gender: 'female', trait: 'keen_forester', tintHex: 0xf2e4e4 },
  { id: 'villager-owen', name: 'Owen', gender: 'male', trait: 'gentle_hands', tintHex: 0xeaf0f6 },
  { id: 'villager-lyra', name: 'Lyra', gender: 'female', trait: 'green_thumb', tintHex: 0xf8f0dc },
  { id: 'villager-torin', name: 'Alder', gender: 'male', trait: 'keen_forester', tintHex: 0xe0ece0 },
  { id: 'villager-nora', name: 'Nora', gender: 'female', trait: 'stalwart_heart', tintHex: 0xf2e2de },
  { id: 'villager-hal', name: 'Hal', gender: 'male', trait: 'sturdy_mason', tintHex: 0xece6da },
  { id: 'villager-iris', name: 'Iris', gender: 'female', trait: 'gentle_hands', tintHex: 0xecf0f4 },
];

const CHILD_NAME_POOL: readonly { name: string; gender: VillagerGender }[] = [
  { name: 'Pip', gender: 'male' },
  { name: 'Clara', gender: 'female' },
  { name: 'Finn', gender: 'male' },
  { name: 'Maeve', gender: 'female' },
  { name: 'Toby', gender: 'male' },
  { name: 'Daisy', gender: 'female' },
  { name: 'Leo', gender: 'male' },
  { name: 'Rose', gender: 'female' },
  { name: 'Jude', gender: 'male' },
  { name: 'Fern', gender: 'female' },
  { name: 'Sam', gender: 'male' },
  { name: 'Ivy', gender: 'female' },
];

/** Exact tile location of the Bandit Captive Rope Post at the mid-NE Bandit Scout Outpost */
export const CAPTIVE_CAMP_TX = 92.2;
export const CAPTIVE_CAMP_TY = 69.2;

/** Rustic Town Task Board location in the central Forest Clearing Camp (clear of tent, campfire, pond & walking paths) */
export const TASK_BOARD_TX = 91.4;
export const TASK_BOARD_TY = 87.0;

const GATHER_SPOTS: readonly { tx: number; ty: number; itemId: ItemId }[] = [
  { tx: 84.0, ty: 86.5, itemId: 'timber_log' },
  { tx: 84.5, ty: 91.5, itemId: 'wild_berries' },
  { tx: 93.8, ty: 86.2, itemId: 'timber_log' },
  { tx: 87.5, ty: 93.8, itemId: 'wild_berries' },
  { tx: 91.5, ty: 84.4, itemId: 'timber_log' },
];

const CAMP_IDLE_SPOTS: readonly { tx: number; ty: number }[] = [
  { tx: 89.6, ty: 89.4 },
  { tx: 88.8, ty: 91.0 },
  { tx: 90.8, ty: 89.0 },
  { tx: 91.4, ty: 90.6 },
  { tx: 90.0, ty: 91.4 },
];

export class VillagerManager {
  readonly villagers: VillagerRecord[] = [];
  playerFamily: PlayerFamilySaveState = createDefaultPlayerFamilyState();
  taskPriorities: Record<TownTaskCategory, TaskPriority> = {
    build: 'high',
    heal: 'high',
    farm: 'normal',
    livestock: 'normal',
    trade: 'normal',
    fish: 'normal',
    gather: 'normal',
    mine: 'high',
    scout: 'off',
    guard: 'normal',
  };
  private claimedCaveSeams: ClaimedCaveSeam[] = [];
  private caveSeamCursor = 0;
  private nextRecruitIndex = 0;
  private nextChildCounter = 1;
  private familyCheckTimer = 40;
  private visitorArrivalTimer = 10;
  private sicknessTimerSec = 140;
  private contagionTimerSec = 24;
  private gatherSpotCursor = 0;
  private listeners = new Set<() => void>();
  private activeNav: {
    findPath?: VillagerSettlementPerks['findPath'];
    hasLineOfSight?: VillagerSettlementPerks['hasLineOfSight'];
    getNavVersion?: VillagerSettlementPerks['getNavVersion'];
  } = {};

  private captiveSpawnTx = CAPTIVE_CAMP_TX;
  private captiveSpawnTy = CAPTIVE_CAMP_TY;
  private extraCaptiveSpawns: Array<{
    id: string;
    name: string;
    tx: number;
    ty: number;
    gender?: 'male' | 'female';
    traitId?: string;
    starterWeapon?: ItemId;
  }> = [];

  constructor(captiveSpawn?: { tx: number; ty: number }) {
    if (captiveSpawn) {
      this.captiveSpawnTx = captiveSpawn.tx;
      this.captiveSpawnTy = captiveSpawn.ty;
    }
    this.reset();
  }

  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  setCaptiveSpawn(tx: number, ty: number): void {
    this.captiveSpawnTx = tx;
    this.captiveSpawnTy = ty;
  }

  setCaptiveSpawns(
    spawns: ReadonlyArray<{
      id: string;
      name: string;
      tx: number;
      ty: number;
      gender?: 'male' | 'female';
      traitId?: string;
      starterWeapon?: ItemId;
    }>,
  ): void {
    const elara = spawns.find((s) => s.id === 'villager-elara');
    if (elara) {
      this.captiveSpawnTx = elara.tx;
      this.captiveSpawnTy = elara.ty;
    }
    this.extraCaptiveSpawns = spawns.filter((s) => s.id !== 'villager-elara').map((s) => ({ ...s }));
  }

  /** Adds any newly generated world captives (Bram/Freya) missing from a legacy save */
  ensureWorldCaptivesPresent(): void {
    for (const c of this.extraCaptiveSpawns) {
      if (this.villagers.some((v) => v.id === c.id)) continue;
      this.villagers.push(this.buildExtraCaptiveRecord(c));
    }
    this.emit();
  }

  private buildExtraCaptiveRecord(c: {
    id: string;
    name: string;
    tx: number;
    ty: number;
    gender?: 'male' | 'female';
    traitId?: string;
    starterWeapon?: ItemId;
  }): VillagerRecord {
    const isFreya = c.id === 'villager-freya';
    const trait =
      c.traitId && c.traitId in VILLAGER_TRAITS
        ? (c.traitId as VillagerTraitId)
        : isFreya
          ? 'stalwart_heart'
          : 'sturdy_mason';
    return this.createRecord({
      id: c.id,
      name: c.name,
      gender: c.gender ?? (isFreya ? 'female' : 'male'),
      lifeStage: 'adult',
      trait,
      status: 'captive',
      homeBuildingId: null,
      tx: c.tx,
      ty: c.ty,
      facing: 'SW',
      hp: VILLAGER_BASE_MAX_HP,
      maxHp: VILLAGER_BASE_MAX_HP,
      friendship: 12,
      giftsReceived: 0,
      rescuedFromWild: true,
      tintHex: isFreya ? 0xf2deda : 0xe4ecd8,
      equipment: { weapon: c.starterWeapon ?? null, armor: null },
      roleSkills: isFreya
        ? { build: 0, farm: 0, livestock: 0, trade: 0, fish: 0, gather: 5, mine: 0, scout: 20, guard: 25, healer: 0 }
        : { build: 25, farm: 20, livestock: 5, trade: 0, fish: 0, gather: 10, mine: 10, scout: 0, guard: 0, healer: 0 },
    });
  }

  registerClaimedCaveSeam(seam: ClaimedCaveSeam): boolean {
    if (this.claimedCaveSeams.some((s) => s.caveId === seam.caveId)) return false;
    this.claimedCaveSeams.push(seam);
    this.emit();
    return true;
  }

  getClaimedCaveSeams(): readonly ClaimedCaveSeam[] {
    return this.claimedCaveSeams;
  }

  reset(captiveSpawn?: { tx: number; ty: number }): void {
    if (captiveSpawn) {
      this.captiveSpawnTx = captiveSpawn.tx;
      this.captiveSpawnTy = captiveSpawn.ty;
    }
    this.villagers.length = 0;
    this.claimedCaveSeams = [];
    this.caveSeamCursor = 0;
    this.taskPriorities = {
      build: 'high',
      heal: 'high',
      farm: 'normal',
      livestock: 'normal',
      trade: 'normal',
      fish: 'normal',
      gather: 'normal',
      mine: 'high',
      scout: 'off',
      guard: 'normal',
    };
    this.nextRecruitIndex = 0;
    this.nextChildCounter = 1;
    this.familyCheckTimer = 40;
    this.playerFamily = createDefaultPlayerFamilyState();
    this.visitorArrivalTimer = 10;
    this.sicknessTimerSec = 140;
    this.contagionTimerSec = 24;
    this.gatherSpotCursor = 0;

    // Unique-trait captive traveler Elara held at the seeded Bandit Scout Captive Outpost!
    this.villagers.push(
      this.createRecord({
        id: 'villager-elara',
        name: 'Elara',
        gender: 'female',
        lifeStage: 'adult',
        trait: 'gentle_hands',
        status: 'captive',
        homeBuildingId: null,
        tx: this.captiveSpawnTx,
        ty: this.captiveSpawnTy,
        facing: 'SW',
        hp: VILLAGER_BASE_MAX_HP,
        maxHp: VILLAGER_BASE_MAX_HP,
        friendship: 15,
        giftsReceived: 0,
        rescuedFromWild: true,
        tintHex: 0xffffff,
        equipment: { weapon: null, armor: null },
        roleSkills: { build: 0, farm: 10, livestock: 10, trade: 0, fish: 0, gather: 5, mine: 0, scout: 0, guard: 0, healer: 35 },
      }),
    );
    for (const c of this.extraCaptiveSpawns) {
      this.villagers.push(this.buildExtraCaptiveRecord(c));
    }
    this.emit();
  }

  private createRecord(s: VillagerSaveRecord): VillagerRecord {
    const duty: VillagerDuty =
      s.duty === 'guard' ||
      s.duty === 'soldier' ||
      s.duty === 'rancher' ||
      s.duty === 'trader' ||
      s.duty === 'fisher' ||
      s.duty === 'healer' ||
      s.duty === 'scout'
        ? s.duty
        : 'civilian';
    const equipment: VillagerEquipment = {
      weapon: s.equipment?.weapon && isVillagerWeapon(s.equipment.weapon) ? s.equipment.weapon : null,
      armor: s.equipment?.armor && isVillagerArmor(s.equipment.armor) ? s.equipment.armor : null,
    };
    const roleSkills: VillagerRoleSkills = {
      build: s.roleSkills?.build ?? 0,
      farm: s.roleSkills?.farm ?? 0,
      livestock: s.roleSkills?.livestock ?? 0,
      trade: s.roleSkills?.trade ?? 0,
      fish: s.roleSkills?.fish ?? 0,
      gather: s.roleSkills?.gather ?? 0,
      mine: s.roleSkills?.mine ?? 0,
      scout: s.roleSkills?.scout ?? 0,
      guard: s.roleSkills?.guard ?? 0,
      healer: s.roleSkills?.healer ?? 0,
    };
    const computedMax = getVillagerCombatStats({ equipment, roleSkills, trait: s.trait }).maxHp;
    const prevMax = typeof s.maxHp === 'number' && s.maxHp > 0 ? s.maxHp : computedMax;
    const ratio = prevMax > 0 ? Math.max(0, Math.min(1, s.hp / prevMax)) : 1;
    const normalizedHp = Math.max(1, Math.min(computedMax, Math.round(ratio * computedMax)));
    return {
      ...s,
      hp: normalizedHp,
      maxHp: computedMax,
      duty,
      equipment,
      roleSkills,
      spouseId: s.spouseId ?? null,
      parentIds: s.parentIds ? [s.parentIds[0], s.parentIds[1]] : undefined,
      mentorshipFocus: s.mentorshipFocus ?? null,
      mentorshipTimerSec: 0,
      ageSec: typeof s.ageSec === 'number' ? Math.max(0, s.ageSec) : s.lifeStage === 'adult' ? AGE_ADULT_SEC : 0,
      familyCooldownSec: 0,
      ailment: s.ailment && s.ailment.kind in AILMENT_DEFS
        ? {
            kind: s.ailment.kind,
            severity: AILMENT_DEFS[s.ailment.kind].severity,
            progress: Math.max(0, Math.min(99, s.ailment.progress)),
            stabilizedTimerSec: Math.max(0, s.ailment.stabilizedTimerSec ?? 0),
          }
        : null,
      immunityTimerSec: typeof s.immunityTimerSec === 'number' ? Math.max(0, s.immunityTimerSec) : 0,
      activity: s.status === 'captive' ? 'captive' : s.status === 'visiting' ? 'visiting' : 'idle',
      taskLabel:
        s.status === 'captive'
          ? 'Bound Captive (Needs Rescue!)'
          : s.status === 'visiting'
            ? 'Wandering Traveler (At Campfire)'
            : duty === 'soldier'
              ? 'Garrison Soldier'
              : duty === 'guard'
                ? 'On Guard Patrol'
                : duty === 'healer'
                  ? 'Village Healer'
                  : duty === 'rancher'
                    ? 'Tending Livestock'
                    : duty === 'trader'
                      ? 'Market & Caravan Duty'
                      : duty === 'fisher'
                        ? 'Fishing at the Water'
                        : duty === 'scout'
                          ? 'Scouting the Frontier'
                          : 'Resting at Camp',
      targetTx: s.tx,
      targetTy: s.ty,
      targetBuildingId: null,
      assignedDefenseId: null,
      targetChestId: null,
      targetPlotKey: null,
      targetAnimalId: null,
      targetPatientId: null,
      targetEnemyId: null,
      targetCaveId: null,
      inCaveId: null,
      caveTx: 0,
      caveTy: 0,
      activeTradeOrderId: null,
      activeCaravanId: null,
      carryItem: null,
      workTimer: 0,
      idleTimer: 1.5,
      walkPhase: 0,
      hitFlashTimer: 0,
      attackCooldown: 0,
      navPath: null,
      navGoalTx: s.tx,
      navGoalTy: s.ty,
      navVersion: -1,
      navAgeSec: 0,
      stuckTimerSec: 0,
      lastCheckTx: s.tx,
      lastCheckTy: s.ty,
      steerSide: 1,
    };
  }

  getById(id: string): VillagerRecord | undefined {
    return this.villagers.find((v) => v.id === id);
  }

  isPlayerSpouse(v: VillagerRecord): boolean {
    return isPlayerSpouseId(v.spouseId);
  }

  isPlayerChild(v: VillagerRecord): boolean {
    return Boolean(v.parentIds?.some((pid) => isPlayerSpouseId(pid)));
  }

  getPlayerSpouse(): VillagerRecord | null {
    return (
      this.villagers.find(
        (v) => v.status === 'resident' && v.temporaryAllyTimer === undefined && isPlayerSpouseId(v.spouseId),
      ) ?? null
    );
  }

  getPlayerChildren(): VillagerRecord[] {
    return this.villagers.filter(
      (v) => v.status === 'resident' && v.temporaryAllyTimer === undefined && this.isPlayerChild(v),
    );
  }

  getPlayerGrandchildren(): VillagerRecord[] {
    const childIds = new Set(this.getPlayerChildren().map((c) => c.id));
    if (childIds.size === 0) return [];
    return this.villagers.filter(
      (v) =>
        v.status === 'resident' &&
        v.temporaryAllyTimer === undefined &&
        !this.isPlayerChild(v) &&
        Boolean(v.parentIds?.some((pid) => childIds.has(pid))),
    );
  }

  areCloseRelatives(a: VillagerRecord, b: VillagerRecord): boolean {
    if (a.id === b.id) return true;
    if (a.parentIds?.includes(b.id) || b.parentIds?.includes(a.id)) return true;
    if (a.parentIds && b.parentIds) {
      if (a.parentIds.some((pid) => b.parentIds!.includes(pid))) return true;
    }
    return false;
  }

  getPlayerHomeId(buildings?: BuildingManager): string | null {
    const id = this.playerFamily.homeBuildingId;
    if (!id) return null;
    if (!buildings) return id;
    const inst = buildings.get(id);
    if (!inst) return null;
    const info = getBuildingBedInfo(inst, buildings);
    if (info.housingKind !== 'family_home' || info.beds <= 0) return null;
    return id;
  }

  getHomeOccupantCount(homeId: string): number {
    const resCount = this.villagers.filter(
      (r) => r.status === 'resident' && r.temporaryAllyTimer === undefined && r.homeBuildingId === homeId,
    ).length;
    return resCount + (this.playerFamily.homeBuildingId === homeId ? 1 : 0);
  }

  isHearthBlessingActive(): boolean {
    return this.playerFamily.hearthBlessingTimerSec > 0 && this.getPlayerSpouse() !== null;
  }

  getResidents(): VillagerRecord[] {
    return this.villagers.filter((v) => v.status === 'resident' && v.temporaryAllyTimer === undefined);
  }

  getVisitors(): VillagerRecord[] {
    return this.villagers.filter((v) => v.status === 'visiting');
  }

  getCaptives(): VillagerRecord[] {
    return this.villagers.filter((v) => v.status === 'captive');
  }

  getAvailableEscortCount(): number {
    return this.getResidents().filter(
      (v) =>
        v.lifeStage === 'adult' &&
        v.temporaryAllyTimer === undefined &&
        (v.duty === 'guard' || v.duty === 'soldier') &&
        v.activity !== 'trade_caravan' &&
        v.activity !== 'trade_escort' &&
        v.activity !== 'guard_fight',
    ).length;
  }

  /** Claims up to `count` adult Guard/Soldier residents to escort a physical Trade Caravan using their real stats. */
  claimEscortsForCaravan(count: number, caravanId: string, cityName: string): EscortVillagerInfo[] {
    const wanted = Math.max(0, Math.min(2, Math.floor(count)));
    if (wanted === 0) return [];
    const candidates = this.getResidents()
      .filter(
        (v) =>
          v.lifeStage === 'adult' &&
          v.temporaryAllyTimer === undefined &&
          (v.duty === 'guard' || v.duty === 'soldier') &&
          v.activity !== 'trade_caravan' &&
          v.activity !== 'trade_escort' &&
          v.activity !== 'guard_fight',
      )
      .sort((a, b) => {
        const sA = getVillagerCombatStats(a).attackDamage + (a.duty === 'soldier' ? 4 : 0);
        const sB = getVillagerCombatStats(b).attackDamage + (b.duty === 'soldier' ? 4 : 0);
        return sB - sA;
      });
    const chosen: EscortVillagerInfo[] = [];
    for (const v of candidates.slice(0, wanted)) {
      const stats = getVillagerCombatStats(v);
      v.activity = 'trade_escort';
      v.activeCaravanId = caravanId;
      v.assignedDefenseId = null;
      v.targetEnemyId = null;
      v.taskLabel = `Escorting Caravan → ${cityName}`;
      chosen.push({
        id: v.id,
        name: v.name,
        gender: v.gender,
        tintHex: v.tintHex,
        duty: v.duty === 'soldier' ? 'soldier' : 'guard',
        attackDamage: stats.attackDamage,
        defense: stats.defense,
      });
    }
    if (chosen.length > 0) this.emit();
    return chosen;
  }

  getDutyCounts(): {
    civilians: number;
    scouts: number;
    healers: number;
    ranchers: number;
    traders: number;
    fishers: number;
    guards: number;
    soldiers: number;
  } {
    let civilians = 0;
    let scouts = 0;
    let healers = 0;
    let ranchers = 0;
    let traders = 0;
    let fishers = 0;
    let guards = 0;
    let soldiers = 0;
    for (const v of this.getResidents()) {
      if (v.duty === 'soldier') soldiers++;
      else if (v.duty === 'guard') guards++;
      else if (v.duty === 'healer') healers++;
      else if (v.duty === 'rancher') ranchers++;
      else if (v.duty === 'trader') traders++;
      else if (v.duty === 'fisher') fishers++;
      else if (v.duty === 'scout') scouts++;
      else civilians++;
    }
    return { civilians, scouts, healers, ranchers, traders, fishers, guards, soldiers };
  }

  getSickOrWoundedResidents(): VillagerRecord[] {
    return this.getResidents().filter((v) => v.ailment !== null);
  }

  /** Inflicts an illness or battle wound on a permanent resident (respects immunity unless `force` is true). */
  inflictAilment(villagerId: string, kind: VillagerAilmentKind, initialProgress = 12, force = false): boolean {
    const v = this.villagers.find((r) => r.id === villagerId && r.status === 'resident' && r.temporaryAllyTimer === undefined);
    if (!v) return false;
    const def = AILMENT_DEFS[kind];
    if (!force && v.immunityTimerSec > 0) return false;
    if (!force && v.ailment && v.ailment.severity >= def.severity) return false;
    v.ailment = {
      kind,
      severity: def.severity,
      progress: Math.max(5, Math.min(90, initialProgress)),
      stabilizedTimerSec: 0,
    };
    this.emit();
    return true;
  }

  /** Administers 1 medicine item to a resident villager (shared by player Talk/Gift & Healer NPCs). */
  treatVillagerWithItem(
    villagerId: string,
    itemId: ItemId,
    healerBonusImmunity = 0,
  ): { ok: boolean; cured: boolean; healedHp: number; message: string } {
    const v = this.getById(villagerId);
    if (!v || v.status !== 'resident') {
      return { ok: false, cured: false, healedHp: 0, message: 'Only village residents can be treated.' };
    }
    const def = getItemDef(itemId);
    if (!isMedicineItem(itemId) || !def.medicineTier) {
      return { ok: false, cured: false, healedHp: 0, message: 'That item is not a medicine.' };
    }
    if (!v.ailment && v.hp >= v.maxHp) {
      return { ok: false, cured: false, healedHp: 0, message: `${v.name} is already healthy and at full HP!` };
    }

    const baseHeal = def.villagerHealAmount ?? def.healAmount ?? 40;
    const oldHp = v.hp;
    if (!v.ailment) {
      v.hp = Math.min(v.maxHp, v.hp + baseHeal);
      v.friendship = Math.min(100, v.friendship + 6);
      this.emit();
      return {
        ok: true,
        cured: false,
        healedHp: Math.round(v.hp - oldHp),
        message: `Treated ${v.name} with ${def.name} (+${Math.round(v.hp - oldHp)} HP).`,
      };
    }

    const aDef = AILMENT_DEFS[v.ailment.kind];
    if (def.medicineTier >= v.ailment.severity) {
      v.ailment = null;
      v.immunityTimerSec = (itemId === 'crystal_elixir' ? 240 : 150) + healerBonusImmunity;
      v.hp = Math.min(v.maxHp, v.hp + baseHeal);
      v.friendship = Math.min(100, v.friendship + 10);
      if (v.activity === 'seek_infirmary') {
        v.activity = 'idle';
        v.taskLabel = 'Fully Recovered!';
        v.idleTimer = 1.0;
      }
      this.emit();
      return {
        ok: true,
        cured: true,
        healedHp: Math.round(v.hp - oldHp),
        message: `Cured ${v.name}'s ${aDef.name} with ${def.name}! (+${Math.round(v.hp - oldHp)} HP)`,
      };
    }

    // Lower-tier medicine stabilizes and eases progression instead of fully curing
    const heal = Math.round(baseHeal * 0.6);
    v.hp = Math.min(v.maxHp, v.hp + heal);
    v.ailment.progress = Math.max(5, v.ailment.progress - 35);
    v.ailment.stabilizedTimerSec = Math.max(v.ailment.stabilizedTimerSec, 25);
    v.friendship = Math.min(100, v.friendship + 6);
    this.emit();
    return {
      ok: true,
      cured: false,
      healedHp: Math.round(v.hp - oldHp),
      message: `${def.name} eased ${v.name}'s ${aDef.name} (-35% severity), but a Tier ${aDef.minMedicineTier} remedy is needed to cure it!`,
    };
  }

  /** Assigns a resident villager as a Civilian worker, Village Guard, or Garrison Soldier (stats come from equipped gear!). */
  setVillagerDuty(villagerId: string, duty: VillagerDuty): boolean {
    const v = this.villagers.find((r) => r.id === villagerId && r.status === 'resident');
    if (!v || v.temporaryAllyTimer !== undefined) return false;
    if (v.lifeStage !== 'adult' && duty !== 'civilian') return false;
    if (v.duty === duty) return false;

    v.duty = duty;
    v.assignedDefenseId = null;

    if (duty === 'guard' || duty === 'soldier') {
      if (v.activity !== 'guard_fight') {
        v.activity = 'idle';
        v.targetBuildingId = null;
        v.targetChestId = null;
        v.targetPlotKey = null;
        v.targetCaveId = null;
        v.inCaveId = null;
        v.carryItem = null;
        v.idleTimer = 0.2;
      }
      v.taskLabel = duty === 'soldier' ? 'Garrison Soldier' : 'On Guard Patrol';
    } else if (duty === 'healer') {
      v.activity = 'idle';
      v.targetPatientId = null;
      v.taskLabel = 'Village Healer';
      v.idleTimer = 0.2;
    } else if (duty === 'rancher') {
      v.activity = 'idle';
      v.targetAnimalId = null;
      v.taskLabel = 'Tending Livestock';
      v.idleTimer = 0.2;
    } else if (duty === 'trader') {
      if (v.activity !== 'trade_caravan') {
        v.activity = 'idle';
        v.activeTradeOrderId = null;
        v.taskLabel = 'Market & Caravan Duty';
        v.idleTimer = 0.2;
      }
    } else if (duty === 'fisher') {
      v.activity = 'idle';
      v.taskLabel = 'Heading to Fish';
      v.idleTimer = 0.2;
    } else if (duty === 'scout') {
      v.activity = 'idle';
      v.scoutLegCount = 0;
      v.taskLabel = 'Preparing to Scout';
      v.idleTimer = 0.2;
    } else if (v.activity === 'idle') {
      v.taskLabel = 'Resting at Camp';
      v.idleTimer = 0.2;
    }

    this.emit();
    return true;
  }

  /** Equips or unequips a weapon or armor piece on a resident villager; scales HP proportionally to new Max HP. */
  equipVillagerItem(
    villagerId: string,
    slot: 'weapon' | 'armor',
    itemId: ItemId | null,
  ): { ok: boolean; previousItemId: ItemId | null; reason?: string } {
    const v = this.villagers.find((r) => r.id === villagerId && r.status === 'resident');
    if (!v || v.temporaryAllyTimer !== undefined) {
      return { ok: false, previousItemId: null, reason: 'Only village residents can change equipment.' };
    }
    if (v.lifeStage !== 'adult') {
      return { ok: false, previousItemId: null, reason: 'Children & teenagers cannot equip combat gear yet.' };
    }
    if (itemId !== null) {
      if (slot === 'weapon' && !isVillagerWeapon(itemId)) {
        return { ok: false, previousItemId: null, reason: 'That item is not a weapon.' };
      }
      if (slot === 'armor' && !isVillagerArmor(itemId)) {
        return { ok: false, previousItemId: null, reason: 'That item is not armor.' };
      }
    }

    const previousItemId = v.equipment[slot];
    if (previousItemId === itemId) {
      return { ok: true, previousItemId: null };
    }

    const oldMax = v.maxHp;
    const ratio = oldMax > 0 ? Math.max(0, Math.min(1, v.hp / oldMax)) : 1;
    v.equipment[slot] = itemId;
    const newMax = getVillagerCombatStats(v).maxHp;
    v.maxHp = newMax;
    v.hp = Math.max(1, Math.min(newMax, Math.round(ratio * newMax)));
    this.emit();
    return { ok: true, previousItemId };
  }

  /** Returns detailed bed breakdown across Family Homes, Group Dwellings, Shop Quarters, and bonus tier beds. */
  getHousingSummary(buildings: BuildingManager, bonusBeds = 0): HousingSummary {
    let familyHomeBeds = 0;
    let groupDwellingBeds = 0;
    let shopQuartersBeds = 0;
    let familyHomeCount = 0;
    const marriedHomeIds = this.getMarriedHomeIds();
    let availableFamilyHomes = 0;

    for (const inst of buildings.getAll()) {
      const info = getBuildingBedInfo(inst, buildings);
      if (info.beds <= 0) continue;
      if (info.housingKind === 'family_home') {
        familyHomeBeds += info.beds;
        familyHomeCount++;
        if (!marriedHomeIds.has(inst.id)) availableFamilyHomes++;
      } else if (info.housingKind === 'group_dwelling') {
        groupDwellingBeds += info.beds;
      } else if (info.housingKind === 'shop_quarters') {
        shopQuartersBeds += info.beds;
      }
    }

    const safeBonus = Math.max(0, bonusBeds);
    const totalBeds = familyHomeBeds + groupDwellingBeds + shopQuartersBeds + safeBonus;
    const playerHomeValid = this.getPlayerHomeId(buildings) !== null ? 1 : 0;
    const occupiedBeds = this.getResidents().filter((r) => r.homeBuildingId !== null).length + playerHomeValid;
    return {
      totalBeds,
      familyHomeBeds,
      groupDwellingBeds,
      shopQuartersBeds,
      bonusBeds: safeBonus,
      occupiedBeds,
      familyHomeCount,
      availableFamilyHomes,
    };
  }

  /** Total resident villager beds across Family Homes, Group Dwellings, Shop Quarters, and Settlement Tier bonuses. */
  getHousingBeds(buildings: BuildingManager, bonusBeds = 0): number {
    return this.getHousingSummary(buildings, bonusBeds).totalBeds;
  }

  private getMarriedHomeIds(): Set<string> {
    const ids = new Set<string>();
    if (this.playerFamily.homeBuildingId) ids.add(this.playerFamily.homeBuildingId);
    for (const r of this.getResidents()) {
      if (r.spouseId && r.homeBuildingId) ids.add(r.homeBuildingId);
    }
    return ids;
  }

  private findOpenBedForSingle(buildings: BuildingManager, excludeHomeIds?: Set<string>): BuildingInstance | undefined {
    const all = buildings.getAll().filter((b) => getBuildingBedInfo(b, buildings).beds > 0);
    // Prefer shop quarters & group dwellings first so private Family Homes remain open for married couples & the player!
    const order = ['shop_quarters', 'group_dwelling', 'family_home'] as const;
    for (const kind of order) {
      for (const b of all) {
        if (excludeHomeIds?.has(b.id)) continue;
        if (b.id === this.playerFamily.homeBuildingId) continue;
        const info = getBuildingBedInfo(b, buildings);
        if (info.housingKind !== kind) continue;
        if (this.getHomeOccupantCount(b.id) < info.beds) return b;
      }
    }
    return undefined;
  }

  /** Returns an active private Family Home not currently claimed by a married couple or the player. */
  findAvailableFamilyHome(buildings: BuildingManager): BuildingInstance | null {
    const marriedHomes = this.getMarriedHomeIds();
    for (const b of buildings.getAll()) {
      const info = getBuildingBedInfo(b, buildings);
      if (info.housingKind === 'family_home' && info.beds >= 2 && !marriedHomes.has(b.id)) {
        return b;
      }
    }
    return null;
  }

  getHouseDemolishBlockReason(buildingId: string): string | null {
    if (buildingId === this.playerFamily.homeBuildingId) {
      return 'Cannot demolish your claimed Family Home! Move your family to another Small House first.';
    }
    const marriedLivingHere = this.getResidents().some((r) => r.homeBuildingId === buildingId && r.spouseId !== null);
    if (marriedLivingHere) {
      return 'Cannot demolish a Family Home while a married couple lives inside it.';
    }
    return null;
  }

  /** Claims an active private Family Home for the player (and relocates their spouse/unmarried children into it). */
  claimPlayerHome(
    buildingId: string,
    buildings: BuildingManager,
  ): { ok: boolean; reason?: string; message?: string } {
    const home = buildings.get(buildingId);
    if (!home) return { ok: false, reason: 'Building not found.' };
    const info = getBuildingBedInfo(home, buildings);
    if (info.housingKind !== 'family_home' || info.beds < 2) {
      return { ok: false, reason: 'Only a completed Small House or Family Homestead can be claimed as your Family Home.' };
    }
    if (this.playerFamily.homeBuildingId === home.id) {
      return { ok: true, message: 'This is already your Family Home.' };
    }
    const otherMarried = this.getResidents().some(
      (r) => r.homeBuildingId === home.id && r.spouseId !== null && !isPlayerSpouseId(r.spouseId),
    );
    if (otherMarried) {
      return { ok: false, reason: 'Another married couple already lives in this Family Home.' };
    }

    const spouse = this.getPlayerSpouse();
    const myKids = this.getPlayerChildren().filter((k) => k.homeBuildingId === this.playerFamily.homeBuildingId || !k.spouseId);
    const neededBeds = 1 + (spouse ? 1 : 0) + myKids.length;
    if (info.beds < neededBeds) {
      return {
        ok: false,
        reason: `Your family needs ${neededBeds} beds, but this house only has ${info.beds}. Upgrade to a Family Homestead (5 Beds)!`,
      };
    }

    // Relocate unrelated single occupants
    const exclude = new Set([home.id]);
    const familyIds = new Set<string>(myKids.map((k) => k.id));
    if (spouse) familyIds.add(spouse.id);
    for (const other of this.getResidents()) {
      if (familyIds.has(other.id)) continue;
      if (other.homeBuildingId === home.id) {
        const alt = this.findOpenBedForSingle(buildings, exclude);
        other.homeBuildingId = alt?.id ?? null;
      }
    }

    this.playerFamily.homeBuildingId = home.id;
    if (spouse) spouse.homeBuildingId = home.id;
    for (const kid of myKids) kid.homeBuildingId = home.id;
    this.emit();
    return {
      ok: true,
      message: `Claimed ${buildings.getCurrentTierDef(home).name} as your Family Home!`,
    };
  }

  canProposeTo(
    villagerId: string,
    buildings: BuildingManager,
  ): {
    ok: boolean;
    reason?: string;
    hasHearts: boolean;
    hasHome: boolean;
    isEligibleTarget: boolean;
    playerAlreadyMarried: boolean;
  } {
    const playerAlreadyMarried = this.getPlayerSpouse() !== null;
    const v = this.getById(villagerId);
    const isEligibleTarget = Boolean(
      v &&
        v.status === 'resident' &&
        v.temporaryAllyTimer === undefined &&
        v.lifeStage === 'adult' &&
        !v.spouseId &&
        !this.isPlayerChild(v),
    );
    const hasHearts = Boolean(v && v.friendship >= PLAYER_MARRIAGE_MIN_FRIENDSHIP);
    const hasHome = this.getPlayerHomeId(buildings) !== null || this.findAvailableFamilyHome(buildings) !== null;

    if (playerAlreadyMarried) {
      return { ok: false, reason: 'You are already married!', hasHearts, hasHome, isEligibleTarget, playerAlreadyMarried };
    }
    if (!v || !isEligibleTarget) {
      return {
        ok: false,
        reason: 'Only an unmarried adult resident outside your immediate family can accept a proposal.',
        hasHearts,
        hasHome,
        isEligibleTarget,
        playerAlreadyMarried,
      };
    }
    if (!hasHearts) {
      return {
        ok: false,
        reason: `Raise ${v.name} to 4+ Friendship Hearts (${v.friendship}/${PLAYER_MARRIAGE_MIN_FRIENDSHIP}) before proposing!`,
        hasHearts,
        hasHome,
        isEligibleTarget,
        playerAlreadyMarried,
      };
    }
    if (!hasHome) {
      return {
        ok: false,
        reason: 'Build or claim an available private Family Home (Small House / Family Homestead) first!',
        hasHearts,
        hasHome,
        isEligibleTarget,
        playerAlreadyMarried,
      };
    }
    return { ok: true, hasHearts, hasHome, isEligibleTarget, playerAlreadyMarried };
  }

  /** Marries the local player to an eligible adult resident (consumes ring in caller). */
  marryPlayerToVillager(
    villagerId: string,
    buildings: BuildingManager,
    playTimeSec = 0,
  ): { ok: boolean; reason?: string; homeId?: string; spouse?: VillagerRecord; message?: string } {
    const check = this.canProposeTo(villagerId, buildings);
    if (!check.ok) return { ok: false, reason: check.reason };
    const spouse = this.getById(villagerId)!;

    const existingHomeId = this.getPlayerHomeId(buildings);
    const home = existingHomeId ? buildings.get(existingHomeId)! : this.findAvailableFamilyHome(buildings);
    if (!home) {
      return { ok: false, reason: 'Needs an available private Family Home (Small House / Family Homestead).' };
    }

    const exclude = new Set([home.id]);
    for (const other of this.getResidents()) {
      if (other.id === spouse.id) continue;
      if (other.homeBuildingId === home.id && !other.spouseId) {
        const alt = this.findOpenBedForSingle(buildings, exclude);
        other.homeBuildingId = alt?.id ?? null;
      }
    }

    this.playerFamily = {
      homeBuildingId: home.id,
      marriedAtPlayTimeSec: Math.round(playTimeSec),
      spouseGiftCooldownSec: 0,
      hearthBlessingTimerSec: HEARTH_BLESSING_DURATION_SEC,
      childCooldownSec: 0,
      spouseFollowing: false,
    };
    spouse.spouseId = LOCAL_PLAYER_SPOUSE_ID;
    spouse.homeBuildingId = home.id;
    spouse.friendship = 100;
    spouse.familyCooldownSec = 0;
    this.emit();
    return {
      ok: true,
      homeId: home.id,
      spouse,
      message: `♥ You married ${spouse.name} and moved into your ${buildings.getCurrentTierDef(home).name}! Hearthside Blessing granted!`,
    };
  }

  /** Welcomes a child for the player & their spouse inside their shared Family Home. */
  tryHavePlayerChild(
    buildings: BuildingManager,
    customName?: string,
    preferredGender?: 'male' | 'female' | 'random',
  ): { ok: boolean; reason?: string; child?: VillagerRecord; message?: string } {
    const spouse = this.getPlayerSpouse();
    if (!spouse) {
      return { ok: false, reason: 'Marry a resident villager first to start a family!' };
    }
    if (this.playerFamily.childCooldownSec > 0) {
      return {
        ok: false,
        reason: `Wait ${Math.ceil(this.playerFamily.childCooldownSec)}s before welcoming another child.`,
      };
    }
    const homeId = this.getPlayerHomeId(buildings);
    const home = homeId ? buildings.get(homeId) : undefined;
    if (!home) {
      return { ok: false, reason: 'Claim a private Family Home (Small House / Family Homestead) first.' };
    }
    const info = getBuildingBedInfo(home, buildings);
    const occupants = this.getHomeOccupantCount(home.id);
    if (occupants >= info.beds) {
      return {
        ok: false,
        reason: `Family Home is full (${occupants}/${info.beds} Beds) — upgrade to Family Homestead (5 Beds) for more room!`,
      };
    }

    const usedNames = new Set(this.villagers.map((r) => r.name.toLowerCase()));
    const poolPick =
      CHILD_NAME_POOL.find((p) => !usedNames.has(p.name.toLowerCase())) ??
      CHILD_NAME_POOL[(this.nextChildCounter - 1) % CHILD_NAME_POOL.length];
    const gender: VillagerGender =
      preferredGender === 'male' || preferredGender === 'female' ? preferredGender : poolPick.gender;
    const childName = sanitizeChildName(customName, poolPick.name);
    const trait: VillagerTraitId = spouse.trait;
    const baseHp = VILLAGER_BASE_MAX_HP + VILLAGER_TRAITS[trait].bonusMaxHp;
    const childId = `child-${this.nextChildCounter++}`;
    const defaultFocus: ChildMentorshipFocus =
      trait === 'sturdy_mason'
        ? 'build'
        : trait === 'green_thumb'
          ? 'farm'
          : trait === 'keen_forester'
            ? 'gather'
            : trait === 'stalwart_heart'
              ? 'guard'
              : 'healer';

    const approach = this.getBuildingApproachPoint(home, buildings);
    const child = this.createRecord({
      id: childId,
      name: childName,
      gender,
      lifeStage: 'baby',
      trait,
      status: 'resident',
      homeBuildingId: home.id,
      tx: approach.tx + (Math.random() - 0.5) * 0.6,
      ty: approach.ty + (Math.random() - 0.5) * 0.4,
      facing: 'SE',
      hp: baseHp,
      maxHp: baseHp,
      friendship: 60,
      giftsReceived: 0,
      rescuedFromWild: false,
      tintHex: 0xfff8e4,
      duty: 'civilian',
      equipment: { weapon: null, armor: null },
      spouseId: null,
      parentIds: [LOCAL_PLAYER_SPOUSE_ID, spouse.id],
      mentorshipFocus: defaultFocus,
      ageSec: 0,
      roleSkills: { build: 0, farm: 0, livestock: 0, trade: 0, fish: 0, gather: 0, mine: 0, scout: 0, guard: 0, healer: 0 },
    });
    child.taskLabel = 'Infant at Home';
    this.villagers.push(child);
    this.playerFamily.childCooldownSec = PLAYER_CHILD_COOLDOWN_SEC;
    this.emit();
    return {
      ok: true,
      child,
      message: `★ You & ${spouse.name} welcomed baby ${child.name} into your ${buildings.getCurrentTierDef(home).name}!`,
    };
  }

  setSpouseFollowing(following: boolean): { ok: boolean; reason?: string } {
    const spouse = this.getPlayerSpouse();
    if (!spouse) return { ok: false, reason: 'You are not married yet.' };
    if (following) {
      if (spouse.activity === 'trade_caravan' || spouse.activity === 'trade_escort') {
        return { ok: false, reason: `${spouse.name} is away on a trade caravan right now.` };
      }
      if (spouse.ailment && spouse.ailment.progress >= 65) {
        return { ok: false, reason: `${spouse.name} is too unwell to travel — treat them first!` };
      }
      this.playerFamily.spouseFollowing = true;
      spouse.activity = 'spouse_follow';
      spouse.taskLabel = 'Adventuring Together';
      spouse.targetBuildingId = null;
      spouse.targetChestId = null;
      spouse.targetPlotKey = null;
      spouse.inCaveId = null;
      spouse.carryItem = null;
    } else {
      this.playerFamily.spouseFollowing = false;
      if (spouse.activity === 'spouse_follow') {
        spouse.activity = 'idle';
        spouse.taskLabel = 'Resting at Home';
        spouse.idleTimer = 0.5;
      }
    }
    this.emit();
    return { ok: true };
  }

  claimSpouseCarePackage(
    playerHpRatio: number,
  ): { ok: boolean; reason?: string; itemId?: ItemId; count?: number; quote?: string } {
    const spouse = this.getPlayerSpouse();
    if (!spouse) return { ok: false, reason: 'You are not married yet.' };
    if (this.playerFamily.spouseGiftCooldownSec > 0) {
      return {
        ok: false,
        reason: `Next care package ready in ${Math.ceil(this.playerFamily.spouseGiftCooldownSec)}s.`,
      };
    }
    const hasSick = this.getSickOrWoundedResidents().length > 0;
    const pkg = pickSpouseCarePackage(spouse.trait, playerHpRatio, hasSick);
    this.playerFamily.spouseGiftCooldownSec = SPOUSE_GIFT_COOLDOWN_SEC;
    spouse.friendship = 100;
    this.emit();
    return { ok: true, itemId: pkg.itemId, count: pkg.count, quote: pkg.quote };
  }

  grantHearthsideBlessing(): boolean {
    if (!this.getPlayerSpouse()) return false;
    this.playerFamily.hearthBlessingTimerSec = HEARTH_BLESSING_DURATION_SEC;
    this.emit();
    return true;
  }

  setChildMentorship(childId: string, focus: ChildMentorshipFocus): boolean {
    const child = this.getById(childId);
    if (!child || !this.isPlayerChild(child)) return false;
    child.mentorshipFocus = focus;
    this.emit();
    return true;
  }

  renamePlayerChild(childId: string, rawName: string): { ok: boolean; newName?: string } {
    const child = this.getById(childId);
    if (!child || !this.isPlayerChild(child)) return { ok: false };
    const next = sanitizeChildName(rawName, child.name);
    if (!next) return { ok: false };
    child.name = next;
    this.emit();
    return { ok: true, newName: next };
  }

  /** Marries two unmarried adult residents ONLY if an available private Family Home exists! */
  tryMarryVillagers(
    villagerAId: string,
    villagerBId: string,
    buildings: BuildingManager,
  ): { ok: boolean; reason?: string; homeId?: string; message?: string } {
    if (villagerAId === villagerBId) return { ok: false, reason: 'Choose two different residents.' };
    const a = this.getById(villagerAId);
    const b = this.getById(villagerBId);
    if (!a || !b || a.status !== 'resident' || b.status !== 'resident') {
      return { ok: false, reason: 'Both must be village residents.' };
    }
    if (a.temporaryAllyTimer !== undefined || b.temporaryAllyTimer !== undefined) {
      return { ok: false, reason: 'Temporary allies cannot settle down here.' };
    }
    if (a.lifeStage !== 'adult' || b.lifeStage !== 'adult') {
      return { ok: false, reason: 'Only adult villagers can marry.' };
    }
    if (a.spouseId || b.spouseId) {
      return { ok: false, reason: 'One of these villagers is already married.' };
    }
    if (this.areCloseRelatives(a, b)) {
      return { ok: false, reason: 'Close family members cannot marry.' };
    }

    const home = this.findAvailableFamilyHome(buildings);
    if (!home) {
      return {
        ok: false,
        reason:
          'Needs an available private Family Home (Small House / Family Homestead) — Group Dwellings & Shop Quarters cannot house married families!',
      };
    }

    // Relocate any single non-spouse occupants temporarily sleeping in this cottage
    const exclude = new Set([home.id]);
    for (const other of this.getResidents()) {
      if (other.id === a.id || other.id === b.id) continue;
      if (other.homeBuildingId === home.id && !other.spouseId) {
        const alt = this.findOpenBedForSingle(buildings, exclude);
        other.homeBuildingId = alt?.id ?? null;
      }
    }

    a.spouseId = b.id;
    b.spouseId = a.id;
    a.homeBuildingId = home.id;
    b.homeBuildingId = home.id;
    a.friendship = Math.min(100, a.friendship + 15);
    b.friendship = Math.min(100, b.friendship + 15);
    a.familyCooldownSec = 60;
    b.familyCooldownSec = 60;
    this.emit();
    return {
      ok: true,
      homeId: home.id,
      message: `${a.name} and ${b.name} married and moved into their new ${buildings.getCurrentTierDef(home).name}!`,
    };
  }

  /** Lets a married adult couple welcome a child ONLY if they share an active Family Home with an open bed! */
  tryHaveChild(
    parentId: string,
    buildings: BuildingManager,
  ): { ok: boolean; reason?: string; child?: VillagerRecord; message?: string } {
    const a = this.getById(parentId);
    if (!a || a.status !== 'resident' || a.lifeStage !== 'adult' || !a.spouseId) {
      return { ok: false, reason: 'Only a married adult couple can have children.' };
    }
    const b = this.getById(a.spouseId);
    if (!b || b.status !== 'resident' || b.lifeStage !== 'adult') {
      return { ok: false, reason: 'Spouse is not living in the village.' };
    }
    const home = a.homeBuildingId ? buildings.get(a.homeBuildingId) : undefined;
    if (!home) {
      return { ok: false, reason: 'This couple needs a private Family Home (Small House / Family Homestead).' };
    }
    const info = getBuildingBedInfo(home, buildings);
    if (info.housingKind !== 'family_home' || info.beds <= 0) {
      return { ok: false, reason: 'Children can only be raised in a private Family Home.' };
    }
    const occupants = this.getResidents().filter((r) => r.homeBuildingId === home.id).length;
    if (occupants >= info.beds) {
      return {
        ok: false,
        reason: `Family Home is full (${occupants}/${info.beds} Beds) — upgrade to Family Homestead (5 Beds) for more room!`,
      };
    }

    const pick = CHILD_NAME_POOL[(this.nextChildCounter - 1) % CHILD_NAME_POOL.length];
    const trait = this.nextChildCounter % 2 === 0 ? a.trait : b.trait;
    const baseHp = VILLAGER_BASE_MAX_HP + VILLAGER_TRAITS[trait].bonusMaxHp;
    const childId = `child-${this.nextChildCounter++}`;
    const child = this.createRecord({
      id: childId,
      name: pick.name,
      gender: pick.gender,
      lifeStage: 'baby',
      trait,
      status: 'resident',
      homeBuildingId: home.id,
      tx: a.tx + 0.4,
      ty: a.ty + 0.4,
      facing: 'SE',
      hp: baseHp,
      maxHp: baseHp,
      friendship: 35,
      giftsReceived: 0,
      rescuedFromWild: false,
      tintHex: 0xfff8e4,
      duty: 'civilian',
      equipment: { weapon: null, armor: null },
      spouseId: null,
      parentIds: [a.id, b.id],
      ageSec: 0,
      roleSkills: { build: 0, farm: 0, livestock: 0, trade: 0, fish: 0, gather: 0, mine: 0, scout: 0, guard: 0, healer: 0 },
    });
    child.taskLabel = 'Infant at Home';
    this.villagers.push(child);
    a.familyCooldownSec = 95;
    b.familyCooldownSec = 95;
    this.emit();
    return {
      ok: true,
      child,
      message: `${a.name} & ${b.name} welcomed baby ${child.name} into their ${buildings.getCurrentTierDef(home).name}!`,
    };
  }

  setTaskPriority(cat: TownTaskCategory, priority: TaskPriority): void {
    if (this.taskPriorities[cat] === priority) return;
    this.taskPriorities[cat] = priority;
    this.emit();
  }

  cycleTaskPriority(cat: TownTaskCategory): TaskPriority {
    const cur = this.taskPriorities[cat];
    const next: TaskPriority = cur === 'high' ? 'normal' : cur === 'normal' ? 'off' : 'high';
    this.taskPriorities[cat] = next;
    this.emit();
    return next;
  }

  /** Trigger faster traveler arrival as soon as the player completes a Small House! */
  notifyHousingBuilt(): void {
    if (this.visitorArrivalTimer > 3.0) {
      this.visitorArrivalTimer = 2.5;
    }
  }

  /** Rescue a captive traveler in the outer woods (e.g., Elara at the NE Bandit Scout Camp) */
  rescueCaptive(villagerId: string): { rescued: boolean; xpReward: number; villager?: VillagerRecord } {
    const v = this.getById(villagerId);
    if (!v || v.status !== 'captive') return { rescued: false, xpReward: 0 };
    v.status = 'resident';
    v.friendship = Math.min(100, v.friendship + 25); // Starts with 2 Hearts of gratitude!
    v.activity = 'idle';
    v.taskLabel = 'Heading Home to Camp';
    v.targetTx = TOWN_CENTER_TX + 0.6;
    v.targetTy = TOWN_CENTER_TY + 1.2;
    v.idleTimer = 0.2;
    this.emit();
    return { rescued: true, xpReward: 35, villager: v };
  }

  /** Welcome a visiting traveler into the village (prefers Shop Quarters & Group Dwellings, preserving Family Homes!) */
  recruitVisitor(
    villagerId: string,
    buildings: BuildingManager,
    bonusBeds = 0,
  ): { recruited: boolean; reason?: string; villager?: VillagerRecord } {
    const v = this.getById(villagerId);
    if (!v || v.status !== 'visiting') return { recruited: false, reason: 'No longer visiting.' };
    const summary = this.getHousingSummary(buildings, bonusBeds);
    const playerBed = this.getPlayerHomeId(buildings) !== null ? 1 : 0;
    if (summary.totalBeds <= 0 || this.getResidents().length + playerBed >= summary.totalBeds) {
      return { recruited: false, reason: 'Build a House, Longhouse, Forge, or Granary to add beds first!' };
    }
    const openHome = this.findOpenBedForSingle(buildings);
    v.status = 'resident';
    v.homeBuildingId = openHome?.id ?? null;
    v.friendship = Math.min(100, v.friendship + 10);
    v.activity = 'idle';
    v.taskLabel = 'Settling into Camp';
    v.idleTimer = 1.0;
    this.visitorArrivalTimer = 18;
    this.emit();
    return { recruited: true, villager: v };
  }

  declineVisitor(villagerId: string): boolean {
    const idx = this.villagers.findIndex((v) => v.id === villagerId && v.status === 'visiting');
    if (idx === -1) return false;
    this.villagers.splice(idx, 1);
    this.visitorArrivalTimer = 28;
    this.emit();
    return true;
  }

  /** Gift 1 item to a resident or visitor to raise Friendship Hearts! */
  giftItem(
    villagerId: string,
    itemId: ItemId,
  ): { ok: boolean; reason?: string; pointsGained: number; newHearts: number; reaction: string } {
    const v = this.getById(villagerId);
    if (!v || v.status === 'captive') {
      return { ok: false, reason: 'Rescue them first!', pointsGained: 0, newHearts: 0, reaction: '' };
    }
    const def = getItemDef(itemId);
    if (def.category === 'tool' || def.category === 'weapon' || def.category === 'armor') {
      return {
        ok: false,
        reason:
          def.category === 'tool'
            ? 'Keep your tools — gift food, crops, or materials instead!'
            : 'Equip weapons & armor on villagers directly instead of gifting them!',
        pointsGained: 0,
        newHearts: getFriendshipHearts(v.friendship),
        reaction: '',
      };
    }

    if (isMedicineItem(itemId) && v.status === 'resident' && (v.ailment || v.hp < v.maxHp)) {
      const treated = this.treatVillagerWithItem(villagerId, itemId);
      if (treated.ok) {
        return {
          ok: true,
          pointsGained: treated.cured ? 10 : 6,
          newHearts: getFriendshipHearts(v.friendship),
          reaction: treated.cured
            ? `"Thank the Highlands! That ${def.name} chased the sickness right out of me — I feel strong again!"`
            : `"Oh, that ${def.name} eases the ache... thank you for watching out for me."`,
        };
      }
    }

    if (itemId === 'wedding_ring') {
      return {
        ok: false,
        reason: 'Use "Propose Marriage" in the Talk window to present your Highland Promise Ring!',
        pointsGained: 0,
        newHearts: getFriendshipHearts(v.friendship),
        reaction: '',
      };
    }

    let gain = 10;
    let reaction = `"Thank you kindly for the ${def.name} — this will come in handy around camp!"`;
    if (
      itemId === 'root_stew' ||
      itemId === 'berry_tart' ||
      itemId === 'roasted_meat' ||
      itemId === 'highland_omelet' ||
      itemId === 'highland_cheese' ||
      itemId === 'grilled_fish' ||
      itemId === 'smoked_salmon' ||
      itemId === 'fish_chowder' ||
      itemId === 'salted_cod'
    ) {
      gain = 22;
      reaction = `"Whoa, fresh ${def.name}?! That's the best meal I've had in seasons — thank you!"`;
    } else if (def.category === 'consumable' || def.category === 'seed') {
      gain = 14;
      reaction = `"Fresh ${def.name}! Nothing beats Highland harvests — I appreciate you thinking of me."`;
    } else if (v.trait === 'sturdy_mason' && (itemId === 'timber_log' || itemId === 'rough_stone' || itemId === 'iron_ingot')) {
      gain = 18;
      reaction = `"Fine ${def.name}! With supplies like this we'll turn this clearing into a real town in no time!"`;
    }

    v.friendship = Math.min(100, v.friendship + gain);
    v.giftsReceived += 1;
    this.emit();
    return {
      ok: true,
      pointsGained: gain,
      newHearts: getFriendshipHearts(v.friendship),
      reaction,
    };
  }

  /** Context-aware Highland dialogue reflecting status, trait, task, weather & friendship! */
  getDialogue(v: VillagerRecord, season: Season, weather: string): string {
    if (v.status === 'visiting') {
      const traitDef = VILLAGER_TRAITS[v.trait];
      return `"Greetings, traveler! I spotted your smoke rising over the Highland pines and saw you've built sturdy shelter. I'm ${v.name} — folks call me a ${traitDef.name}. Mind if I settle in and pitch in on the Town Task Board?"`;
    }
    if (v.ailment) {
      const aDef = AILMENT_DEFS[v.ailment.kind];
      return `"*cough* This ${aDef.name} is wearing me down (${Math.round(v.ailment.progress)}%)... Please brew a Tier ${aDef.minMedicineTier} remedy or send our Healer soon!"`;
    }
    if (this.isPlayerSpouse(v)) {
      const kidNames = this.getPlayerChildren().map((c) => c.name);
      return getSpouseDialogue(
        v.name,
        v.trait,
        season,
        weather,
        kidNames,
        this.playerFamily.spouseFollowing,
        v.activity === 'guard_fight',
      );
    }
    if (this.isPlayerChild(v)) {
      const spouse = this.getPlayerSpouse();
      return getPlayerChildDialogue(v.name, v.lifeStage, v.mentorshipFocus, spouse?.name ?? null, season);
    }
    if (v.duty === 'healer') {
      return `"I keep watch over the sick and wounded. Build or upgrade a Village Infirmary and stock Poultices, Salves, or Crystal Panaceas so nobody falls to fever!"`;
    }
    const hearts = getFriendshipHearts(v.friendship);
    if (weather === 'rain') {
      return `"Good Highland rain saves us trips to the pond! Don't worry, I'll keep an eye on the Task Board while you explore."`;
    }
    if (season === 'winter') {
      return `"Crisp winter air out here, eh? Good thing the crops rest safe under the frost and our campfire stays roaring."`;
    }
    if (v.rescuedFromWild && hearts <= 2) {
      return `"I still can't thank you enough for pulling me out of that bandit camp! Assign me as Healer anytime there's an Infirmary or medicine to tend our neighbors."`;
    }
    if (v.activity === 'build_hammer' || v.activity === 'haul_pickup' || v.activity === 'haul_deliver') {
      return `"Making steady progress on the construction site! Check the Town Task Board anytime if you want me shifting priorities."`;
    }
    if (v.activity === 'farm_water' || v.activity === 'farm_harvest') {
      return `"The soil in this clearing is rich as gold. I'll keep the plots watered and stash ripe harvests straight into our Town Chests!"`;
    }
    if (v.activity === 'guard_fight') {
      return `"Stay sharp — trouble crept too close to camp! Together we'll drive them back into the deep woods!"`;
    }
    if (hearts >= 4) {
      return `"This clearing really feels like home now, friend. Whatever you want to build next — homes, walls, farms — count me in!"`;
    }
    return `"Good day! Set whatever jobs you need on the Town Task Board (E at the board or press V) and I'll get right to work."`;
  }

  findNearbyVillager(playerTx: number, playerTy: number, maxDist = 1.9): VillagerRecord | null {
    let best: VillagerRecord | null = null;
    let bestD = maxDist;
    for (const v of this.villagers) {
      if (v.inCaveId) continue;
      const d = Math.hypot(v.tx - playerTx, v.ty - playerTy);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    return best;
  }

  private getWorkSpeed(v: VillagerRecord, role: VillagerRoleId, settlementMult = 1.0): number {
    const trait = VILLAGER_TRAITS[v.trait];
    const traitMatch =
      trait.bonusRole === role || (role === 'livestock' && v.trait === 'gentle_hands');
    const traitMult = traitMatch ? trait.workSpeedMultiplier : 1.0;
    const rank = getRoleLevel(v.roleSkills[role]).level;
    const ailmentMult = v.ailment ? AILMENT_DEFS[v.ailment.kind].workSpeedMult : 1.0;
    return traitMult * (1 + (rank - 1) * 0.2) * Math.max(1.0, settlementMult) * ailmentMult;
  }

  /** Shifts any villager (captive, visitor, or resident) out of walls, buildings, props, or water. */
  sanitizePositions(findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number }): void {
    for (const v of this.villagers) {
      const oldTx = v.tx;
      const oldTy = v.ty;
      const safe = findSafeSpawn(oldTx, oldTy);
      v.tx = safe.tx;
      v.ty = safe.ty;
      if (
        (v.activity === 'captive' || v.activity === 'idle') &&
        Math.hypot(v.targetTx - oldTx, v.targetTy - oldTy) < 0.25
      ) {
        v.targetTx = safe.tx;
        v.targetTy = safe.ty;
      }
    }
  }

  private moveToward(
    v: VillagerRecord,
    tx: number,
    ty: number,
    speed: number,
    dt: number,
    resolveMove: (x: number, y: number, fromX?: number, fromY?: number) => { x: number; y: number },
    isOnRoad?: (tx: number, ty: number) => boolean,
  ): boolean {
    const dxGoal = tx - v.tx;
    const dyGoal = ty - v.ty;
    const distGoal = Math.hypot(dxGoal, dyGoal);
    if (distGoal <= 0.22) {
      v.navPath = null;
      v.stuckTimerSec = 0;
      return true;
    }

    const roadMult = isOnRoad?.(v.tx, v.ty) ? 1.3 : 1.0;
    const ailmentSpd = v.ailment ? AILMENT_DEFS[v.ailment.kind].moveSpeedMult : 1.0;
    const effSpeed = speed * roadMult * ailmentSpd;

    let stepTargetTx = tx;
    let stepTargetTy = ty;

    const { findPath, hasLineOfSight, getNavVersion } = this.activeNav;
    const needPath =
      Boolean(findPath) &&
      (distGoal >= 1.8 || (hasLineOfSight ? !hasLineOfSight(v.tx, v.ty, tx, ty, true) : false));

    if (needPath && findPath) {
      const curVer = getNavVersion?.() ?? 0;
      v.navAgeSec += dt;
      const goalMoved = Math.hypot(tx - v.navGoalTx, ty - v.navGoalTy) > 1.0;
      if (
        !v.navPath ||
        v.navPath.length === 0 ||
        goalMoved ||
        v.navVersion !== curVer ||
        v.navAgeSec > 3.5
      ) {
        const computed = findPath(v.tx, v.ty, tx, ty, {
          allowPlayerGates: true,
          preferRoads: distGoal > 12,
          maxNodes: 2400,
        });
        v.navPath = computed.length > 0 ? computed : null;
        v.navGoalTx = tx;
        v.navGoalTy = ty;
        v.navVersion = curVer;
        v.navAgeSec = 0;
      }

      if (v.navPath && v.navPath.length > 0) {
        while (
          v.navPath.length > 1 &&
          Math.hypot(v.navPath[0].tx - v.tx, v.navPath[0].ty - v.ty) <= 0.48
        ) {
          v.navPath.shift();
        }
        const wp = v.navPath[0];
        if (wp) {
          stepTargetTx = wp.tx;
          stepTargetTy = wp.ty;
        }
      }
    } else if (v.navPath) {
      v.navPath = null;
    }

    const dx = stepTargetTx - v.tx;
    const dy = stepTargetTy - v.ty;
    const dist = Math.hypot(dx, dy);
    if (dist <= 0.001) return distGoal <= 0.35;

    const dirX = dx / dist;
    const dirY = dy / dist;
    const step = Math.min(dist, effSpeed * dt);
    const nx = v.tx + dirX * step;
    const ny = v.ty + dirY * step;
    const resolved = resolveMove(nx, ny, v.tx, v.ty);
    const movedDist = Math.hypot(resolved.x - v.tx, resolved.y - v.ty);

    // If blocked against an obstacle mid-step, gently steer along the tangent & trigger repath next tick!
    if (step > 0.004 && movedDist < step * 0.42 && distGoal > 0.85) {
      const tangX = -dirY * v.steerSide;
      const tangY = dirX * v.steerSide;
      const slideRes = resolveMove(v.tx + tangX * step, v.ty + tangY * step, v.tx, v.ty);
      if (Math.hypot(slideRes.x - v.tx, slideRes.y - v.ty) > movedDist + 0.002) {
        v.tx = slideRes.x;
        v.ty = slideRes.y;
      } else {
        v.steerSide *= -1;
        v.tx = resolved.x;
        v.ty = resolved.y;
      }
      v.navPath = null;
    } else {
      v.tx = resolved.x;
      v.ty = resolved.y;
    }

    // Periodic progress check catches subtle back-and-forth stalls
    v.stuckTimerSec += dt;
    if (v.stuckTimerSec >= 0.4) {
      const progress = Math.hypot(v.tx - v.lastCheckTx, v.ty - v.lastCheckTy);
      v.lastCheckTx = v.tx;
      v.lastCheckTy = v.ty;
      v.stuckTimerSec = 0;
      if (progress < 0.12 && distGoal > 0.9) {
        v.navPath = null;
        v.steerSide *= -1;
      }
    }

    v.walkPhase += dt * 9.5;
    v.facing = facingFromDelta(dx, dy);

    // Arrival forgiveness only when very close to the actual goal collider itself
    if (Math.hypot(resolved.x - nx, resolved.y - ny) > 0.08 && distGoal < 0.85) {
      v.navPath = null;
      return true;
    }
    if (distGoal <= 0.28) {
      v.navPath = null;
      return true;
    }
    return false;
  }

  /** Applies lethal raid damage to a resident villager (permanent death at 0 HP; mitigated by equipped armor defense). */
  applyDamageToVillager(
    villagerId: string,
    amount: number,
  ): { applied: number; killed: boolean; villager?: VillagerRecord; droppedEquipment: ItemId[] } {
    const idx = this.villagers.findIndex((v) => v.id === villagerId);
    if (idx < 0 || amount <= 0) return { applied: 0, killed: false, droppedEquipment: [] };
    const v = this.villagers[idx];
    if (v.status === 'captive' || v.lifeStage === 'baby' || v.lifeStage === 'child') {
      return { applied: 0, killed: false, droppedEquipment: [] };
    }
    const { defense } = getVillagerCombatStats(v);
    const dmg = Math.max(1, Math.round(amount * (1 - defense / 100)));
    const prev = v.hp;
    v.hp = Math.max(0, v.hp - dmg);
    v.hitFlashTimer = 0.22;
    const applied = prev - v.hp;
    if (v.hp <= 0) {
      const droppedEquipment: ItemId[] = [];
      if (v.equipment.weapon) droppedEquipment.push(v.equipment.weapon);
      if (v.equipment.armor) droppedEquipment.push(v.equipment.armor);
      if (v.spouseId) {
        if (isPlayerSpouseId(v.spouseId)) {
          this.playerFamily.spouseFollowing = false;
          this.playerFamily.hearthBlessingTimerSec = 0;
        } else {
          const spouse = this.getById(v.spouseId);
          if (spouse) spouse.spouseId = null;
        }
      }
      this.villagers.splice(idx, 1);
      this.emit();
      return { applied, killed: true, villager: v, droppedEquipment };
    }
    if (v.hp < v.maxHp * 0.55 && !v.ailment && v.temporaryAllyTimer === undefined && v.status === 'resident' && Math.random() < 0.38) {
      v.ailment = {
        kind: 'wounded',
        severity: 1,
        progress: 10,
        stabilizedTimerSec: 0,
      };
    }
    this.emit();
    return { applied, killed: false, villager: v, droppedEquipment: [] };
  }

  /** Spawns 2 temporary Allied Vanguard Guards equipped with Soldier Iron Mail & Tempered Iron Swords. */
  spawnAlliedReinforcements(
    cityName: string,
    bannerTintHex: number,
    findSafeSpawn: (tx: number, ty: number) => { tx: number; ty: number },
  ): VillagerRecord[] {
    const created: VillagerRecord[] = [];
    for (let i = 0; i < 2; i++) {
      const safe = findSafeSpawn(TOWN_CENTER_TX + (i === 0 ? -2.2 : 2.2), TOWN_CENTER_TY + 3.2);
      const guard = this.createRecord({
        id: `ally-${cityName.toLowerCase()}-${Date.now()}-${i}`,
        name: `${cityName} Guard`,
        gender: i === 0 ? 'male' : 'female',
        lifeStage: 'adult',
        trait: 'stalwart_heart',
        status: 'resident',
        homeBuildingId: null,
        tx: safe.tx,
        ty: safe.ty,
        facing: 'SE',
        hp: VILLAGER_BASE_MAX_HP + (getItemDef('soldier_iron_armor').bonusMaxHp ?? 0),
        maxHp: VILLAGER_BASE_MAX_HP + (getItemDef('soldier_iron_armor').bonusMaxHp ?? 0),
        friendship: 60,
        giftsReceived: 0,
        rescuedFromWild: false,
        tintHex: bannerTintHex,
        duty: 'soldier',
        equipment: { weapon: 'iron_sword', armor: 'soldier_iron_armor' },
        roleSkills: { build: 0, farm: 0, livestock: 0, trade: 0, fish: 0, gather: 0, mine: 0, scout: 0, guard: 120, healer: 0 },
      });
      guard.temporaryAllyTimer = 95;
      guard.taskLabel = `Allied Vanguard (${cityName})`;
      this.villagers.push(guard);
      created.push(guard);
    }
    this.emit();
    return created;
  }

  /** Awards guard XP and morale/friendship to all surviving residents after repelling a raid! */
  awardRaidDefenseVictory(): void {
    let changed = false;
    for (const v of this.villagers) {
      if (v.status !== 'resident') continue;
      v.roleSkills.guard += 15;
      this.syncVillagerMaxHpOnProgress(v);
      v.friendship = Math.min(100, v.friendship + 6);
      changed = true;
    }
    if (changed) this.emit();
  }

  /** Recomputes Max HP after combat XP gains and grants the newly unlocked HP delta. */
  private syncVillagerMaxHpOnProgress(v: VillagerRecord): void {
    const newMax = getVillagerCombatStats(v).maxHp;
    if (newMax !== v.maxHp) {
      const gained = Math.max(0, newMax - v.maxHp);
      v.maxHp = newMax;
      v.hp = Math.max(1, Math.min(newMax, v.hp + gained));
    }
  }

  /** Main authoritative per-tick update for villager spawning, hauling, building, repairing, farming, gathering & guarding */
  update(
    dt: number,
    buildings: BuildingManager,
    farm: FarmManager,
    storage: StorageManager,
    enemies: EnemyManager,
    resolveMove: (tx: number, ty: number, fromTx?: number, fromTy?: number) => { x: number; y: number },
    findSafeSpawn?: (tx: number, ty: number) => { tx: number; ty: number },
    raidAlert?: VillagerRaidAlert,
    settlementPerks?: VillagerSettlementPerks,
    livestock?: LivestockManager,
    diplomacy?: DiplomacyManager,
  ): VillagerWorldEvent[] {
    const events: VillagerWorldEvent[] = [];
    const perkWorkMult = settlementPerks?.workSpeedMult ?? 1.0;
    const perkGranaryBonus = settlementPerks?.granaryBonusProduce ?? 0;
    const donkeyHaulBonus = livestock?.getTownHaulBonus() ?? 0;
    const infirmaries = getActiveInfirmaryBuildings(buildings);
    const infStats = getInfirmaryStats(buildings);
    this.activeNav = {
      findPath: settlementPerks?.findPath,
      hasLineOfSight: settlementPerks?.hasLineOfSight,
      getNavVersion: settlementPerks?.getNavVersion,
    };
    const moveOnRoad = (
      v: VillagerRecord,
      tx: number,
      ty: number,
      spd: number,
    ) => this.moveToward(v, tx, ty, spd, dt, resolveMove, settlementPerks?.isOnRoad);

    // 1. Tick player family timers (gift cooldown, Hearthside Blessing, child cooldown)
    if (this.playerFamily.spouseGiftCooldownSec > 0) {
      this.playerFamily.spouseGiftCooldownSec = Math.max(0, this.playerFamily.spouseGiftCooldownSec - dt);
    }
    if (this.playerFamily.hearthBlessingTimerSec > 0) {
      this.playerFamily.hearthBlessingTimerSec = Math.max(0, this.playerFamily.hearthBlessingTimerSec - dt);
    }
    if (this.playerFamily.childCooldownSec > 0) {
      this.playerFamily.childCooldownSec = Math.max(0, this.playerFamily.childCooldownSec - dt);
    }
    if (this.playerFamily.homeBuildingId && !this.getPlayerHomeId(buildings)) {
      this.playerFamily.homeBuildingId = null;
    }

    // 1a. Auto-assign any homeless resident to an open bed (prefers Shop Quarters & Group Dwellings!)
    for (const v of this.villagers) {
      if (v.status === 'resident' && !v.homeBuildingId && v.temporaryAllyTimer === undefined) {
        const openHome = this.findOpenBedForSingle(buildings);
        if (openHome) {
          v.homeBuildingId = openHome.id;
        }
      }
    }

    // 1b. Periodic home-gated marriage & childbirth check during peace
    if (raidAlert?.phase !== 'active') {
      this.familyCheckTimer -= dt;
      if (this.familyCheckTimer <= 0) {
        this.familyCheckTimer = 45;
        const freeHome = this.findAvailableFamilyHome(buildings);
        if (freeHome) {
          // Protect villagers courting the player (4+ Hearts) from automatically eloping with another NPC!
          const singles = this.getResidents().filter(
            (r) => r.lifeStage === 'adult' && !r.spouseId && r.friendship < PLAYER_MARRIAGE_MIN_FRIENDSHIP,
          );
          const male = singles.find((s) => s.gender === 'male');
          const female = singles.find((s) => s.gender === 'female' && !this.areCloseRelatives(male ?? s, s));
          if (male && female && !this.areCloseRelatives(male, female)) {
            const mRes = this.tryMarryVillagers(male.id, female.id, buildings);
            if (mRes.ok && mRes.message) {
              events.push({
                type: 'villagers_married',
                villagerId: male.id,
                villagerName: male.name,
                tx: male.tx,
                ty: male.ty,
                buildingId: mRes.homeId,
                message: mRes.message,
              });
            }
          }
        } else {
          const couples = this.getResidents().filter(
            (r) =>
              r.lifeStage === 'adult' &&
              r.spouseId &&
              !isPlayerSpouseId(r.spouseId) &&
              r.familyCooldownSec <= 0,
          );
          for (const parent of couples) {
            const cRes = this.tryHaveChild(parent.id, buildings);
            if (cRes.ok && cRes.child && cRes.message) {
              events.push({
                type: 'child_born',
                villagerId: cRes.child.id,
                villagerName: cRes.child.name,
                tx: cRes.child.tx,
                ty: cRes.child.ty,
                message: cRes.message,
              });
              break;
            }
          }
        }
      }
    }

    // 1c. Periodic sickness outbreaks & contagion checks during peace (needs >= 2 residents for early-game safety)
    if (raidAlert?.phase !== 'active') {
      const permanentResidents = this.getResidents();
      if (permanentResidents.length >= 2) {
        const weatherStr = settlementPerks?.weather ?? 'clear';
        const seasonVal = settlementPerks?.season ?? 'summer';
        const weatherRate = seasonVal === 'winter' || weatherStr === 'rain' || weatherStr === 'snow' ? 1.25 : 1.0;
        const resistRate = 1 - infStats.sicknessResistance;
        this.sicknessTimerSec -= dt * weatherRate * resistRate;
        if (this.sicknessTimerSec <= 0) {
          this.sicknessTimerSec = 115 + Math.random() * 50;
          const kind = pickOutbreakAilment(
            permanentResidents.length,
            seasonVal,
            weatherStr,
            settlementPerks?.raidsDefended ?? 0,
          );
          if (kind) {
            const eligible = permanentResidents.filter(
              (r) =>
                !r.ailment &&
                r.lifeStage !== 'baby' &&
                r.lifeStage !== 'child' &&
                r.immunityTimerSec <= 0 &&
                r.activity !== 'trade_caravan' &&
                r.activity !== 'trade_escort' &&
                r.activity !== 'guard_fight',
            );
            if (eligible.length > 0) {
              const victim = eligible[Math.floor(Math.random() * eligible.length)];
              if (this.inflictAilment(victim.id, kind, 10)) {
                const aDef = AILMENT_DEFS[kind];
                events.push({
                  type: 'villager_sick',
                  villagerId: victim.id,
                  villagerName: victim.name,
                  ailmentName: aDef.name,
                  tx: victim.tx,
                  ty: victim.ty,
                  message: `${victim.name} came down with ${aDef.name}! Build an Infirmary, assign a Healer, or treat them with medicine.`,
                });
              }
            }
          }
        }

        // Contagion check between sick villagers NOT isolated at an Infirmary and close neighbors
        this.contagionTimerSec -= dt;
        if (this.contagionTimerSec <= 0) {
          this.contagionTimerSec = 24;
          const sickNonIsolated = permanentResidents.filter(
            (r) => r.ailment && AILMENT_DEFS[r.ailment.kind].contagious && r.activity !== 'seek_infirmary' && !r.inCaveId,
          );
          const infirmaryHalving = infirmaries.length > 0 ? 0.5 : 1.0;
          for (const src of sickNonIsolated) {
            const aDef = AILMENT_DEFS[src.ailment!.kind];
            for (const other of permanentResidents) {
              if (other.id === src.id || other.ailment || other.immunityTimerSec > 0 || other.inCaveId) continue;
              if (other.activity === 'trade_caravan' || other.activity === 'trade_escort') continue;
              if (Math.hypot(other.tx - src.tx, other.ty - src.ty) <= aDef.contagionRadius) {
                if (Math.random() < aDef.contagionChance * infirmaryHalving) {
                  if (this.inflictAilment(other.id, src.ailment!.kind, 8)) {
                    events.push({
                      type: 'villager_sick',
                      villagerId: other.id,
                      villagerName: other.name,
                      ailmentName: aDef.name,
                      tx: other.tx,
                      ty: other.ty,
                      message: `${other.name} caught ${aDef.name} from ${src.name}!`,
                    });
                    break;
                  }
                }
              }
            }
          }
        }
      }
    }

    // 2. Check if open Housing Beds attract a Wandering Traveler to camp!
    const totalBeds = this.getHousingBeds(buildings, settlementPerks?.bonusBeds ?? 0);
    const residentsCount = this.getResidents().length;
    const hasVisitor = this.villagers.some((v) => v.status === 'visiting');
    if (totalBeds > residentsCount && !hasVisitor && this.nextRecruitIndex < RECRUIT_POOL.length) {
      this.visitorArrivalTimer -= dt;
      if (this.visitorArrivalTimer <= 0) {
        const tpl = RECRUIT_POOL[this.nextRecruitIndex++];
        const maxHp = VILLAGER_BASE_MAX_HP;
        const safeSpawn = findSafeSpawn ? findSafeSpawn(88.8, 93.8) : { tx: 88.8, ty: 93.8 };
        const safeTarget = findSafeSpawn ? findSafeSpawn(90.0, 89.6) : { tx: 90.0, ty: 89.6 };
        const visitor = this.createRecord({
          id: tpl.id,
          name: tpl.name,
          gender: tpl.gender,
          lifeStage: 'adult',
          trait: tpl.trait,
          status: 'visiting',
          homeBuildingId: null,
          tx: safeSpawn.tx,
          ty: safeSpawn.ty,
          facing: 'NE',
          hp: maxHp,
          maxHp,
          friendship: 10,
          giftsReceived: 0,
          rescuedFromWild: false,
          tintHex: tpl.tintHex,
          equipment: { weapon: null, armor: null },
          roleSkills: {
            build: tpl.trait === 'sturdy_mason' ? 20 : 0,
            farm: tpl.trait === 'green_thumb' ? 20 : 0,
            livestock: tpl.trait === 'gentle_hands' ? 20 : 0,
            trade: 0,
            fish: 0,
            gather: tpl.trait === 'keen_forester' ? 20 : 0,
            mine: 0,
            scout: 0,
            guard: tpl.trait === 'stalwart_heart' ? 20 : 0,
            healer: tpl.trait === 'gentle_hands' ? 20 : 0,
          },
        });
        visitor.targetTx = safeTarget.tx;
        visitor.targetTy = safeTarget.ty;
        this.villagers.push(visitor);
        this.visitorArrivalTimer = 24;
        events.push({
          type: 'visitor_arrived',
          villagerId: visitor.id,
          villagerName: visitor.name,
          tx: visitor.tx,
          ty: visitor.ty,
          message: `A wandering traveler (${visitor.name}) arrived at camp! Walk up & press E to welcome them.`,
        });
        this.emit();
      }
    }

    // 3. Update every villager's state machine
    for (let vi = this.villagers.length - 1; vi >= 0; vi--) {
      const v = this.villagers[vi];
      if (v.temporaryAllyTimer !== undefined) {
        const drain = raidAlert?.phase === 'active' ? dt : dt * 4;
        v.temporaryAllyTimer -= drain;
        if (v.temporaryAllyTimer <= 0) {
          this.villagers.splice(vi, 1);
          this.emit();
          continue;
        }
      }
      if (v.hitFlashTimer > 0) v.hitFlashTimer = Math.max(0, v.hitFlashTimer - dt);
      if (v.attackCooldown > 0) v.attackCooldown = Math.max(0, v.attackCooldown - dt);
      if (v.familyCooldownSec > 0) v.familyCooldownSec = Math.max(0, v.familyCooldownSec - dt);
      if (v.immunityTimerSec > 0) v.immunityTimerSec = Math.max(0, v.immunityTimerSec - dt);

      // Check proximity to an active Village Infirmary / Apothecary Hall
      const nearestInfirmary = infirmaries.find(
        (b) => Math.hypot(b.tx + 2.0 - v.tx, b.ty + 2.0 - v.ty) <= 5.5,
      );

      // Sickness & Injury progression (lethal if neglected without a Healer or medicine!)
      if (v.status === 'resident' && v.temporaryAllyTimer === undefined && v.ailment) {
        const aDef = AILMENT_DEFS[v.ailment.kind];
        if (v.ailment.stabilizedTimerSec > 0) {
          v.ailment.stabilizedTimerSec = Math.max(0, v.ailment.stabilizedTimerSec - dt);
        } else {
          const infirmarySlow = nearestInfirmary ? 0.45 : 1.0;
          v.ailment.progress = Math.min(100, v.ailment.progress + aDef.progressPerSec * infirmarySlow * dt);
          v.hp = Math.max(0, v.hp - aDef.hpDrainPerSec * infirmarySlow * dt);
        }
        if (v.ailment.progress >= 100 || v.hp <= 0) {
          const drops: Array<{ itemId: ItemId; count: number }> = [];
          if (v.equipment.weapon) drops.push({ itemId: v.equipment.weapon, count: 1 });
          if (v.equipment.armor) drops.push({ itemId: v.equipment.armor, count: 1 });
          if (v.spouseId) {
            if (isPlayerSpouseId(v.spouseId)) {
              this.playerFamily.spouseFollowing = false;
              this.playerFamily.hearthBlessingTimerSec = 0;
            } else {
              const spouse = this.getById(v.spouseId);
              if (spouse) spouse.spouseId = null;
            }
          }
          events.push({
            type: 'villager_died_sickness',
            villagerId: v.id,
            villagerName: v.name,
            ailmentName: aDef.name,
            tx: v.tx,
            ty: v.ty,
            drops,
            message: `${v.name} succumbed to ${aDef.name}! Build an Infirmary & assign a Healer to save sick residents.`,
          });
          this.villagers.splice(vi, 1);
          this.emit();
          continue;
        }
      }

      if (v.status === 'resident' && v.lifeStage !== 'adult') {
        v.ageSec += dt;
        if (v.lifeStage === 'baby' && v.ageSec >= AGE_CHILD_SEC) {
          v.lifeStage = 'child';
          v.taskLabel = 'Playing near Home';
          events.push({
            type: 'villager_aged_up',
            villagerId: v.id,
            villagerName: v.name,
            tx: v.tx,
            ty: v.ty,
            message: `${v.name} grew from a Baby into a Child!`,
          });
          this.emit();
        } else if (v.lifeStage === 'child' && v.ageSec >= AGE_TEEN_SEC) {
          v.lifeStage = 'teenager';
          v.taskLabel = 'Helping around Camp';
          events.push({
            type: 'villager_aged_up',
            villagerId: v.id,
            villagerName: v.name,
            tx: v.tx,
            ty: v.ty,
            message: `${v.name} grew into a Teenager!`,
          });
          this.emit();
        } else if (v.lifeStage === 'teenager' && v.ageSec >= AGE_ADULT_SEC) {
          v.lifeStage = 'adult';
          v.taskLabel = 'Resting at Camp';
          events.push({
            type: 'villager_aged_up',
            villagerId: v.id,
            villagerName: v.name,
            tx: v.tx,
            ty: v.ty,
            message: `${v.name} came of age as an Adult villager!`,
          });
          this.emit();
        }
      }

      if (v.status === 'captive') {
        v.activity = 'captive';
        v.taskLabel = 'Bound Captive (Press E to Rescue!)';
        continue;
      }

      if (v.status === 'visiting') {
        v.activity = 'visiting';
        v.taskLabel = 'Wandering Traveler (Press E to Welcome)';
        this.moveToward(v, v.targetTx, v.targetTy, 1.85, dt, resolveMove);
        continue;
      }

      // Babies & children stay safe near home instead of fighting or doing heavy labor
      if (v.lifeStage === 'baby' || v.lifeStage === 'child') {
        // Mentorship XP accumulation for player's children
        if (this.isPlayerChild(v) && v.lifeStage === 'child' && v.mentorshipFocus) {
          v.mentorshipTimerSec += dt;
          if (v.mentorshipTimerSec >= CHILD_MENTORSHIP_XP_INTERVAL_SEC) {
            v.mentorshipTimerSec = 0;
            v.roleSkills[v.mentorshipFocus] += CHILD_MENTORSHIP_XP_AMOUNT;
            if (v.mentorshipFocus === 'guard') this.syncVillagerMaxHpOnProgress(v);
          }
        }
        v.activity = 'idle';
        const homeInst = v.homeBuildingId ? buildings.get(v.homeBuildingId) : undefined;
        const homeSpot = homeInst ? this.getBuildingApproachPoint(homeInst, buildings) : null;
        if (raidAlert?.phase === 'active') {
          v.taskLabel = 'Sheltering at Home';
          if (homeSpot) {
            moveOnRoad(v, homeSpot.tx, homeSpot.ty, 2.1);
          }
          continue;
        }
        v.taskLabel = v.lifeStage === 'baby' ? 'Infant at Home' : 'Playing near Home';
        const distHome = Math.hypot(v.targetTx - v.tx, v.targetTy - v.ty);
        if (distHome > 0.35) {
          moveOnRoad(v, v.targetTx, v.targetTy, v.lifeStage === 'baby' ? 0.9 : 1.5);
        }
        v.idleTimer -= dt;
        if (v.idleTimer <= 0) {
          const anchor = homeSpot ?? CAMP_IDLE_SPOTS[Math.floor(Math.random() * CAMP_IDLE_SPOTS.length)];
          const spread = homeSpot ? (v.lifeStage === 'baby' ? 0.9 : 2.1) : 1.8;
          v.targetTx = anchor.tx + (Math.random() - 0.5) * spread;
          v.targetTy = anchor.ty + (Math.random() - 0.5) * spread;
          v.idleTimer = 3.5 + Math.random() * 2.5;
        }
        continue;
      }

      // Teenager mentorship XP accumulation for player's children
      if (this.isPlayerChild(v) && v.lifeStage === 'teenager' && v.mentorshipFocus) {
        v.mentorshipTimerSec += dt;
        if (v.mentorshipTimerSec >= CHILD_MENTORSHIP_XP_INTERVAL_SEC) {
          v.mentorshipTimerSec = 0;
          v.roleSkills[v.mentorshipFocus] += CHILD_MENTORSHIP_XP_AMOUNT;
          if (v.mentorshipFocus === 'guard') this.syncVillagerMaxHpOnProgress(v);
        }
      }

      // Passive camp HP recovery while healthy/resting (boosted near a standing Garrison Banner Post!)
      const nearGuardPost = buildings.getAll().some(
        (b) =>
          b.defId === 'guard_post' &&
          b.tier >= 1 &&
          b.state !== 'building' &&
          buildings.getBuildingHp(b) > 0 &&
          Math.hypot(b.tx + 0.5 - v.tx, b.ty + 0.5 - v.ty) <= 5.5,
      );
      if (v.hp < v.maxHp && !v.ailment) {
        if (nearestInfirmary && nearestInfirmary.tier >= 2) {
          v.hp = Math.min(v.maxHp, v.hp + 3.5 * dt);
        } else if (v.activity === 'idle' || v.activity === 'seek_infirmary') {
          const baseHeal = v.trait === 'gentle_hands' ? 3.5 : 1.8;
          const infBonus = nearestInfirmary ? 2.0 : 0;
          const healRate = nearGuardPost ? baseHeal + 2.7 + infBonus : baseHeal + infBonus;
          v.hp = Math.min(v.maxHp, v.hp + healRate * dt);
        }
      }

      // Send moderately sick/injured residents to isolate & rest at an active Infirmary
      if (
        v.status === 'resident' &&
        v.temporaryAllyTimer === undefined &&
        v.ailment &&
        infirmaries.length > 0 &&
        v.activity !== 'seek_infirmary' &&
        v.activity !== 'guard_fight' &&
        v.activity !== 'trade_caravan' &&
        v.activity !== 'trade_escort' &&
        v.activity !== 'heal_treat_patient' &&
        (v.ailment.progress >= 22 || v.hp < v.maxHp * 0.55)
      ) {
        const inf = infirmaries[0];
        v.activity = 'seek_infirmary';
        v.targetBuildingId = inf.id;
        v.targetTx = inf.tx + 2.0;
        v.targetTy = inf.ty + 4.5;
        v.taskLabel = `Resting at Infirmary (${AILMENT_DEFS[v.ailment.kind].name})`;
      }

      // Re-link any villager whose active caravan (driver or escort) was restored from Save/Load so they never duplicate at camp!
      if (diplomacy && v.activity !== 'trade_caravan' && v.activity !== 'trade_escort') {
        const driving = diplomacy.caravans.find((c) => c.driverVillagerId === v.id);
        if (driving) {
          v.activity = 'trade_caravan';
          v.activeCaravanId = driving.id;
        } else {
          const escorting = diplomacy.caravans.find((c) => c.escortVillagerIds?.includes(v.id));
          if (escorting) {
            v.activity = 'trade_escort';
            v.activeCaravanId = escorting.id;
          }
        }
      }

      // Sync villagers actively leading/pushing or escorting an outgoing trade caravan (safe from local town interrupts!)
      if (v.activity === 'trade_caravan' || v.activity === 'trade_escort') {
        const isEscort = v.activity === 'trade_escort';
        const caravan = diplomacy && v.activeCaravanId ? diplomacy.getCaravanById(v.activeCaravanId) : undefined;
        if (caravan) {
          v.tx = caravan.tx;
          v.ty = caravan.ty;
          v.facing = caravan.facing;
          v.taskLabel = caravan.underAmbush
            ? isEscort
              ? 'Fighting Highway Bandits!'
              : 'Caravan Under Ambush!'
            : isEscort
              ? `Escorting Caravan → ${caravan.cityName}`
              : caravan.handPushed
                ? `Pushing Cart → ${caravan.cityName}`
                : `Leading Caravan → ${caravan.cityName}`;
        } else {
          // Caravan returned home! Release villager beside the Market Chest or Camp Center.
          const mkt = getActiveMarketBuildings(buildings)[0];
          v.tx = mkt ? mkt.tx + (isEscort ? 1.8 : 1.0) : TOWN_CENTER_TX + (isEscort ? 2.6 : 2.0);
          v.ty = mkt ? mkt.ty + 2.5 : TOWN_CENTER_TY + 2.0;
          v.activeCaravanId = null;
          v.activeTradeOrderId = null;
          v.activity = 'idle';
          if (isEscort) {
            v.roleSkills.guard += 14;
            this.syncVillagerMaxHpOnProgress(v);
            v.taskLabel = 'Escort Returned!';
          } else {
            v.roleSkills.trade += 14;
            v.taskLabel = 'Caravan Returned!';
          }
          v.idleTimer = 1.5;
          this.emit();
        }
        continue;
      }

      // Player Spouse Companion Follow mode (adventures alongside hero!)
      const isFollowingSpouse =
        this.isPlayerSpouse(v) &&
        this.playerFamily.spouseFollowing &&
        (!v.ailment || v.ailment.progress < 65);
      if (isFollowingSpouse && settlementPerks?.playerOnOverworld && settlementPerks.playerTx !== undefined && settlementPerks.playerTy !== undefined) {
        const pTx = settlementPerks.playerTx;
        const pTy = settlementPerks.playerTy;
        if (v.activity !== 'guard_fight') {
          let nearEnemy: EnemyInstance | null = null;
          let nearDist = 7.5;
          for (const e of enemies.enemies) {
            if (e.state === 'dead') continue;
            const dP = Math.hypot(e.tx - pTx, e.ty - pTy);
            const dS = Math.hypot(e.tx - v.tx, e.ty - v.ty);
            const d = Math.min(dP, dS);
            if (d < nearDist) {
              nearDist = d;
              nearEnemy = e;
            }
          }
          if (nearEnemy) {
            v.activity = 'guard_fight';
            v.targetEnemyId = nearEnemy.id;
            v.taskLabel = 'Defending You!';
          } else {
            v.activity = 'spouse_follow';
            v.taskLabel = 'Adventuring Together';
          }
        }
      } else if (v.activity === 'spouse_follow' && !this.playerFamily.spouseFollowing) {
        v.activity = 'idle';
        v.taskLabel = 'Resting at Home';
        v.idleTimer = 0.5;
      }

      // Dedicated Guards & Soldiers ALWAYS engage nearby threats regardless of Town Task Board priority (adults only!)
      const isDedicatedDefender = v.lifeStage === 'adult' && (v.duty === 'guard' || v.duty === 'soldier');
      const raidActive = raidAlert?.phase === 'active';
      if (
        v.lifeStage === 'adult' &&
        v.activity !== 'spouse_follow' &&
        (isDedicatedDefender || this.taskPriorities.guard !== 'off') &&
        v.activity !== 'guard_fight'
      ) {
        const threat = this.findTownThreat(v, enemies, raidActive, isDedicatedDefender);
        if (threat) {
          v.activity = 'guard_fight';
          v.targetEnemyId = threat.id;
          v.taskLabel =
            v.duty === 'soldier'
              ? threat.isRaider
                ? 'Engaging Raider!'
                : 'Soldier Intercepting!'
              : threat.isRaider
                ? 'Repelling Raider!'
                : 'Defending Camp!';
        }
      } else if (raidActive && !isDedicatedDefender && this.taskPriorities.guard === 'off' && v.activity !== 'idle') {
        // Non-combatant residents pull back to camp center during active raids
        v.activity = 'idle';
        v.targetTx = TOWN_CENTER_TX + (Math.random() - 0.5) * 2.5;
        v.targetTy = TOWN_CENTER_TY + (Math.random() - 0.5) * 2.5;
        v.taskLabel = 'Taking Shelter';
      }

      switch (v.activity) {
        case 'spouse_follow': {
          const pTx = settlementPerks?.playerTx ?? TOWN_CENTER_TX;
          const pTy = settlementPerks?.playerTy ?? TOWN_CENTER_TY;
          const distP = Math.hypot(pTx - v.tx, pTy - v.ty);
          if (distP > 16) {
            const safe = findSafeSpawn ? findSafeSpawn(pTx - 1.1, pTy + 0.9) : { tx: pTx - 1.1, ty: pTy + 0.9 };
            v.tx = safe.tx;
            v.ty = safe.ty;
            v.targetTx = safe.tx;
            v.targetTy = safe.ty;
          } else if (distP > 2.0) {
            moveOnRoad(v, pTx - 0.9, pTy + 0.7, 3.6);
          } else {
            v.targetTx = v.tx;
            v.targetTy = v.ty;
          }
          break;
        }

        case 'guard_fight': {
          const enemy = enemies.enemies.find((e) => e.id === v.targetEnemyId && e.state !== 'dead');
          const maxPursuit = raidActive ? 28 : isDedicatedDefender ? 22 : 16;
          const nearPlayer =
            isFollowingSpouse &&
            settlementPerks?.playerTx !== undefined &&
            settlementPerks?.playerTy !== undefined &&
            enemy &&
            Math.hypot(enemy.tx - settlementPerks.playerTx, enemy.ty - settlementPerks.playerTy) <= 11;
          if (!enemy || (!nearPlayer && Math.hypot(enemy.tx - TOWN_CENTER_TX, enemy.ty - TOWN_CENTER_TY) > maxPursuit)) {
            v.activity = isFollowingSpouse ? 'spouse_follow' : 'idle';
            v.targetEnemyId = null;
            v.taskLabel = isFollowingSpouse
              ? 'Adventuring Together'
              : v.duty === 'soldier'
                ? 'Garrison Ready'
                : v.duty === 'guard'
                  ? 'Camp Clear'
                  : 'Resting at Camp';
            v.idleTimer = 0.8;
            break;
          }
          const dist = Math.hypot(enemy.tx - v.tx, enemy.ty - v.ty);
          if (dist > 1.35) {
            this.moveToward(v, enemy.tx, enemy.ty, v.duty === 'soldier' ? 2.75 : 2.55, dt, resolveMove);
          } else if (v.attackCooldown <= 0) {
            v.facing = facingFromDelta(enemy.tx - v.tx, enemy.ty - v.ty);
            const { attackDamage: dmg } = getVillagerCombatStats(v);
            const res = enemies.applyDirectDamage(enemy.id, dmg, v.tx, v.ty);
            v.attackCooldown = (v.duty === 'guard' ? 0.98 : v.duty === 'soldier' ? 1.04 : 1.15) / this.getWorkSpeed(v, 'guard');
            if (res.hit) {
              v.roleSkills.guard += res.killed ? 16 : 6;
              this.syncVillagerMaxHpOnProgress(v);
              events.push({
                type: res.killed ? 'guard_kill' : 'guard_hit',
                villagerId: v.id,
                villagerName: v.name,
                tx: enemy.tx,
                ty: enemy.ty,
                damage: res.damageDealt,
                drops: res.drops,
                message: res.killed ? `${v.name} drove off an attacker near camp!` : undefined,
              });
            }
          }
          break;
        }

        case 'build_hammer': {
          const inst = v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined;
          const isRepairing = inst?.state === 'damaged';
          if (!inst || (inst.state !== 'building' && !isRepairing)) {
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.idleTimer = 0.6;
            break;
          }
          const approach = this.getBuildingApproachPoint(inst, buildings);
          const arrived = this.moveToward(v, approach.tx, approach.ty, 2.15, dt, resolveMove);
          if (arrived) {
            v.facing = facingFromDelta(inst.tx - v.tx, inst.ty - v.ty);
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              v.workTimer = 1.65 / this.getWorkSpeed(v, 'build');
              if (isRepairing) {
                const rep = buildings.applyRepairHit(inst.id, 1);
                if (rep.applied) {
                  v.roleSkills.build += rep.fullyRepaired ? 12 : 5;
                  const bName = buildings.getCurrentTierDef(inst).name;
                  events.push({
                    type: rep.fullyRepaired ? 'building_repaired' : 'hammer_hit',
                    villagerId: v.id,
                    villagerName: v.name,
                    tx: approach.tx,
                    ty: approach.ty,
                    buildingId: inst.id,
                    message: rep.fullyRepaired ? `${v.name} fully repaired ${bName}!` : undefined,
                  });
                  if (rep.fullyRepaired) {
                    v.activity = 'idle';
                    v.targetBuildingId = null;
                    v.taskLabel = 'Repairs Complete!';
                    v.idleTimer = 1.0;
                    this.emit();
                  }
                }
              } else {
                const outcome = buildings.applyHammerHit(inst.id, 1);
                if (outcome.applied) {
                  v.roleSkills.build += outcome.completed ? 18 : 7;
                  events.push({
                    type: outcome.completed ? 'build_complete' : 'hammer_hit',
                    villagerId: v.id,
                    villagerName: v.name,
                    tx: approach.tx,
                    ty: approach.ty,
                    buildingId: inst.id,
                    message: outcome.completed
                      ? `${v.name} finished building ${outcome.newTierName}!`
                      : undefined,
                  });
                  if (outcome.completed) {
                    v.activity = 'idle';
                    v.targetBuildingId = null;
                    v.taskLabel = 'Construction Complete!';
                    v.idleTimer = 1.2;
                    this.emit();
                  }
                }
              }
            }
          }
          break;
        }

        case 'haul_pickup': {
          const inst = v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined;
          const chest = v.targetChestId ? storage.getChest(v.targetChestId) : undefined;
          if (!inst || inst.state !== 'supplying' || !chest) {
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.targetChestId = null;
            v.idleTimer = 0.6;
            break;
          }
          const chestTx = chest.scene === 'overworld' ? chest.tx : TOWN_CENTER_TX - 1.2;
          const chestTy = chest.scene === 'overworld' ? chest.ty + 0.5 : TOWN_CENTER_TY - 0.5;
          const arrived = moveOnRoad(v, chestTx, chestTy, 2.1);
          if (arrived) {
            const need = this.findMissingMaterialForBuilding(inst, buildings);
            if (!need) {
              v.activity = 'idle';
              v.targetBuildingId = null;
              v.targetChestId = null;
              break;
            }
            const takeAmt = Math.min(3 + donkeyHaulBonus, need.remaining);
            const taken = storage.removeItemFromChest(chest.id, need.itemId, takeAmt);
            if (taken > 0) {
              v.carryItem = { itemId: need.itemId, count: taken };
              v.activity = 'haul_deliver';
              v.taskLabel = `Hauling ${taken}× ${getItemDef(need.itemId).name}`;
            } else {
              v.activity = 'idle';
              v.targetBuildingId = null;
              v.targetChestId = null;
              v.idleTimer = 1.0;
            }
          }
          break;
        }

        case 'haul_deliver': {
          const inst = v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined;
          if (!inst || !v.carryItem) {
            if (v.carryItem) {
              storage.addItemToTownChests(v.carryItem.itemId, v.carryItem.count);
              v.carryItem = null;
            }
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.idleTimer = 0.6;
            break;
          }
          const approach = this.getBuildingApproachPoint(inst, buildings);
          const arrived = moveOnRoad(v, approach.tx, approach.ty, 2.0);
          if (arrived) {
            const carried = v.carryItem;
            v.carryItem = null;
            const deposited = buildings.depositDirect(inst.id, carried.itemId, carried.count);
            const leftover = carried.count - deposited;
            if (leftover > 0) {
              storage.addItemToTownChests(carried.itemId, leftover);
            }
            if (deposited > 0) {
              v.roleSkills.build += 6;
              events.push({
                type: 'hauled_material',
                villagerId: v.id,
                villagerName: v.name,
                tx: approach.tx,
                ty: approach.ty,
                buildingId: inst.id,
                itemId: carried.itemId,
                count: deposited,
                message: `${v.name} hauled ${deposited}× ${getItemDef(carried.itemId).name} to a building plan.`,
              });
            }
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.targetChestId = null;
            v.idleTimer = 0.6;
            this.emit();
          }
          break;
        }

        case 'farm_water': {
          const plot = v.targetPlotKey ? farm.getAllPlots().find((p) => `${p.tileTx},${p.tileTy}` === v.targetPlotKey) : undefined;
          if (!plot || plot.wateredTimer > 0) {
            v.activity = 'idle';
            v.targetPlotKey = null;
            v.idleTimer = 0.5;
            break;
          }
          const arrived = moveOnRoad(v, plot.tileTx + 0.5, plot.tileTy + 0.5, 2.1);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              farm.waterTileByVillager(plot.tileTx, plot.tileTy);
              v.roleSkills.farm += 5;
              events.push({
                type: 'farm_watered',
                villagerId: v.id,
                villagerName: v.name,
                tx: plot.tileTx + 0.5,
                ty: plot.tileTy + 0.5,
              });
              v.activity = 'idle';
              v.targetPlotKey = null;
              v.idleTimer = 0.4;
            }
          }
          break;
        }

        case 'farm_harvest': {
          const plot = v.targetPlotKey ? farm.getAllPlots().find((p) => `${p.tileTx},${p.tileTy}` === v.targetPlotKey) : undefined;
          if (!plot || !plot.cropId || getCropStage(plot) < 3) {
            v.activity = 'idle';
            v.targetPlotKey = null;
            v.idleTimer = 0.5;
            break;
          }
          const arrived = moveOnRoad(v, plot.tileTx + 0.5, plot.tileTy + 0.5, 2.1);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              const res = farm.harvestPlot(plot.tileTx, plot.tileTy, perkGranaryBonus);
              if (res.harvested && res.cropDef) {
                v.roleSkills.farm += 10;
                const overflowDrops: Array<{ itemId: ItemId; count: number }> = [];
                for (const d of res.drops) {
                  const left = storage.addItemToTownChests(d.itemId, d.count);
                  if (left > 0) overflowDrops.push({ itemId: d.itemId, count: left });
                }
                events.push({
                  type: 'farm_harvested',
                  villagerId: v.id,
                  villagerName: v.name,
                  tx: plot.tileTx + 0.5,
                  ty: plot.tileTy + 0.5,
                  drops: overflowDrops,
                  message:
                    overflowDrops.length === 0
                      ? `${v.name} harvested ${res.cropDef.name} into Town Storage!`
                      : `${v.name} harvested ${res.cropDef.name}!`,
                });
              }
              v.activity = 'idle';
              v.targetPlotKey = null;
              v.idleTimer = 0.5;
              this.emit();
            }
          }
          break;
        }

        case 'livestock_collect': {
          const animal = v.targetAnimalId ? livestock?.getById(v.targetAnimalId) : undefined;
          if (!livestock || !animal || !animal.owned || animal.inTransitCaravanId || !animal.produceReady) {
            v.activity = 'idle';
            v.targetAnimalId = null;
            v.idleTimer = 0.6;
            break;
          }
          const arrived = moveOnRoad(v, animal.tx, animal.ty, 2.25);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              const masterBonus = getRoleLevel(v.roleSkills.livestock).level >= 4 ? 1 : 0;
              const got = livestock.collectProduce(animal.id, masterBonus);
              if (got) {
                v.roleSkills.livestock += 10;
                const left = storage.addItemToTownChests(got.itemId, got.count);
                events.push({
                  type: 'livestock_collected',
                  villagerId: v.id,
                  villagerName: v.name,
                  tx: animal.tx,
                  ty: animal.ty,
                  itemId: got.itemId,
                  count: got.count,
                  drops: left > 0 ? [{ itemId: got.itemId, count: left }] : [],
                  message: `${v.name} collected ${got.count}× ${getItemDef(got.itemId).name} from ${animal.name}!`,
                });
              }
              v.activity = 'idle';
              v.targetAnimalId = null;
              v.idleTimer = 0.5;
              this.emit();
            }
          }
          break;
        }

        case 'livestock_feed': {
          const animal = v.targetAnimalId ? livestock?.getById(v.targetAnimalId) : undefined;
          if (!livestock || !animal || !animal.owned || animal.inTransitCaravanId || animal.hunger >= 75) {
            v.activity = 'idle';
            v.targetAnimalId = null;
            v.idleTimer = 0.6;
            break;
          }
          const arrived = moveOnRoad(v, animal.tx, animal.ty, 2.2);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              const feeds = LIVESTOCK_DEFS[animal.species].feeds;
              let fedItem: ItemId | null = null;
              for (const fid of feeds) {
                const chest = storage.findChestWithItem(fid);
                if (chest && storage.removeItemFromChest(chest.id, fid, 1) > 0) {
                  fedItem = fid;
                  break;
                }
              }
              if (fedItem) {
                livestock.feedAnimal(animal.id, 18);
                v.roleSkills.livestock += 8;
                events.push({
                  type: 'livestock_fed',
                  villagerId: v.id,
                  villagerName: v.name,
                  tx: animal.tx,
                  ty: animal.ty,
                  itemId: fedItem,
                  count: 1,
                });
              }
              v.activity = 'idle';
              v.targetAnimalId = null;
              v.idleTimer = 0.6;
              this.emit();
            }
          }
          break;
        }

        case 'livestock_tend': {
          const animal = v.targetAnimalId ? livestock?.getById(v.targetAnimalId) : undefined;
          if (!livestock || !animal || !animal.owned || animal.inTransitCaravanId) {
            v.activity = 'idle';
            v.targetAnimalId = null;
            v.idleTimer = 0.6;
            break;
          }
          const arrived = moveOnRoad(v, animal.tx, animal.ty, 2.1);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              animal.happiness = Math.min(100, animal.happiness + 12);
              animal.breedCooldownSec = Math.max(0, animal.breedCooldownSec - 12);
              animal.heartFlashTimer = 1.2;
              v.roleSkills.livestock += 5;
              v.activity = 'idle';
              v.targetAnimalId = null;
              v.idleTimer = 1.2;
              this.emit();
            }
          }
          break;
        }

        case 'fish_travel': {
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 1.9);
          if (arrived) {
            v.activity = 'fish_cast';
            const fishLvl = getRoleLevel(v.roleSkills.fish).level;
            v.workTimer = Math.max(4.5, 8.2 / (perkWorkMult * (1 + (fishLvl - 1) * 0.14)));
            v.taskLabel = v.targetBuildingId ? 'Fishing on Lake Dock' : 'Fishing by Shoreline';
          }
          break;
        }

        case 'fish_cast': {
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            const spot = settlementPerks?.findNearestFishingSpot?.(v.tx, v.ty);
            const onDock = Boolean(spot?.onDock || v.targetBuildingId);
            const dockTier = spot?.dockTier ?? (v.targetBuildingId ? 1 : 0);
            const fishId = rollFishSpecies(
              spot?.waterKind ?? 'pond',
              onDock ? 0.5 : 0.2,
              onDock,
              dockTier,
              false,
              true,
              dockTier >= 2 ? 2 : 1,
            );
            const masterBonus = getRoleLevel(v.roleSkills.fish).level >= 4 ? 1 : 0;
            const qty = 1 + masterBonus + (Math.random() < 0.35 ? 1 : 0);
            v.roleSkills.fish += 8;
            v.carryItem = { itemId: fishId, count: qty };
            v.activity = 'fish_return';
            v.taskLabel = `Hauling ${getItemDef(fishId).name}`;
            const dockChest =
              v.targetBuildingId && dockTier >= 2
                ? storage.getChest(getDockChestId(v.targetBuildingId))
                : undefined;
            const dropChest = dockChest ?? storage.getOverworldChests()[0];
            v.targetChestId = dropChest ? dropChest.id : null;
            v.targetTx = dropChest ? dropChest.tx : TOWN_CENTER_TX + 0.4;
            v.targetTy = dropChest ? dropChest.ty + 0.5 : TOWN_CENTER_TY + 0.6;
          }
          break;
        }

        case 'scout_explore': {
          const perks = getScoutPerks(v.roleSkills.scout);
          // Safety retreat if wounded near enemies without sturdy weapons
          const danger = enemies.enemies.find(
            (e) => e.state !== 'dead' && Math.hypot(e.tx - v.tx, e.ty - v.ty) <= 6.0,
          );
          if (danger && (v.hp < v.maxHp * 0.6 || !v.equipment.weapon)) {
            v.activity = 'scout_return';
            v.targetTx = TOWN_CENTER_TX;
            v.targetTy = TOWN_CENTER_TY;
            v.taskLabel = 'Retreating to Camp';
            v.navPath = null;
            break;
          }
          v.scoutRevealTimerSec = (v.scoutRevealTimerSec ?? 0) + dt;
          if (v.scoutRevealTimerSec >= 0.65) {
            v.scoutRevealTimerSec = 0;
            const found = settlementPerks?.onScoutReveal?.(v.tx, v.ty, perks.visionRadius, v.name) ?? 0;
            if (found > 0) {
              v.roleSkills.scout += 18 * found;
            }
          }
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.25 * perks.speedMult);
          if (arrived) {
            const found = settlementPerks?.onScoutReveal?.(v.tx, v.ty, perks.visionRadius, v.name) ?? 0;
            v.roleSkills.scout += 5 + 18 * found;
            v.scoutLegCount = (v.scoutLegCount ?? 0) + 1;
            const nextTarget =
              v.scoutLegCount < 3 ? settlementPerks?.pickUnexploredScoutTarget?.(v.tx, v.ty) : null;
            if (nextTarget) {
              v.targetTx = nextTarget.tx;
              v.targetTy = nextTarget.ty;
              v.taskLabel = 'Scouting the Frontier';
            } else {
              v.scoutLegCount = 0;
              v.activity = 'scout_return';
              v.targetTx = TOWN_CENTER_TX;
              v.targetTy = TOWN_CENTER_TY;
              v.taskLabel = 'Returning with Maps';
            }
          }
          break;
        }

        case 'scout_return': {
          const perks = getScoutPerks(v.roleSkills.scout);
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.25 * perks.speedMult);
          if (arrived) {
            v.activity = 'idle';
            v.idleTimer = 2.0;
            v.taskLabel = 'Sharing Scout Maps';
          }
          break;
        }

        case 'fish_return': {
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.0);
          if (arrived) {
            const carried = v.carryItem;
            v.carryItem = null;
            if (carried) {
              const targetChest = v.targetChestId ? storage.getChest(v.targetChestId) : undefined;
              let left = carried.count;
              if (targetChest) {
                left = storage.addItemToChest(targetChest.id, carried.itemId, left);
              }
              if (left > 0) left = storage.addItemToTownChests(carried.itemId, left);
              events.push({
                type: 'gathered_resource',
                villagerId: v.id,
                villagerName: v.name,
                tx: v.tx,
                ty: v.ty,
                itemId: carried.itemId,
                count: carried.count,
                drops: left > 0 ? [{ itemId: carried.itemId, count: left }] : [],
                message:
                  left === 0
                    ? `${v.name} stored ${carried.count}× ${getItemDef(carried.itemId).name} from fishing.`
                    : `${v.name} caught ${carried.count}× ${getItemDef(carried.itemId).name}.`,
              });
            }
            v.targetChestId = null;
            v.targetBuildingId = null;
            v.activity = 'idle';
            v.taskLabel = 'Caught Fresh Fish';
            v.idleTimer = 1.4;
          }
          break;
        }

        case 'gather_work': {
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.0);
          if (arrived) {
            v.workTimer -= dt;
            if (v.workTimer <= 0) {
              const chosen = v.carryItem?.itemId ?? 'timber_log';
              v.carryItem = { itemId: chosen, count: 2 };
              v.activity = 'gather_return';
              v.taskLabel = `Returning ${getItemDef(chosen).name}`;
              const dropChest = storage.getOverworldChests()[0];
              v.targetTx = dropChest ? dropChest.tx : TOWN_CENTER_TX + 0.4;
              v.targetTy = dropChest ? dropChest.ty + 0.5 : TOWN_CENTER_TY + 0.6;
            }
          }
          break;
        }

        case 'gather_return': {
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.0);
          if (arrived) {
            const carried = v.carryItem;
            v.carryItem = null;
            if (carried) {
              v.roleSkills.gather += 7;
              const left = storage.addItemToTownChests(carried.itemId, carried.count);
              events.push({
                type: 'gathered_resource',
                villagerId: v.id,
                villagerName: v.name,
                tx: v.tx,
                ty: v.ty,
                itemId: carried.itemId,
                count: carried.count,
                drops: left > 0 ? [{ itemId: carried.itemId, count: left }] : [],
                message:
                  left === 0
                    ? `${v.name} stored ${carried.count}× ${getItemDef(carried.itemId).name} in Town Storage.`
                    : `${v.name} gathered ${carried.count}× ${getItemDef(carried.itemId).name} at camp.`,
              });
            }
            v.activity = 'idle';
            v.taskLabel = 'Resting at Camp';
            v.idleTimer = 4.0;
            this.emit();
          }
          break;
        }

        case 'cave_travel_to': {
          const seam = this.claimedCaveSeams.find((s) => s.caveId === v.targetCaveId);
          if (!seam) {
            v.activity = 'idle';
            v.targetCaveId = null;
            v.idleTimer = 1.0;
            break;
          }
          const arrived = moveOnRoad(v, seam.entranceTx, seam.entranceTy, 2.35);
          if (arrived) {
            v.activity = 'cave_mine_inside';
            v.inCaveId = seam.caveId;
            v.caveTx = seam.seamTx + 1.1;
            v.caveTy = seam.seamTy + 0.8;
            v.workTimer = 7.5 / this.getWorkSpeed(v, 'mine');
            v.taskLabel = `Mining ${seam.oreLabel} (${seam.caveName})`;
            this.emit();
          }
          break;
        }

        case 'cave_mine_inside': {
          const seam = this.claimedCaveSeams.find((s) => s.caveId === v.inCaveId);
          if (!seam) {
            v.inCaveId = null;
            v.targetCaveId = null;
            v.activity = 'idle';
            v.idleTimer = 1.0;
            break;
          }
          v.workTimer -= dt;
          if (v.workTimer <= 0) {
            v.tx = seam.entranceTx;
            v.ty = seam.entranceTy;
            v.inCaveId = null;
            v.carryItem = { itemId: seam.oreItemId, count: 3 + donkeyHaulBonus };
            v.activity = 'cave_return';
            v.taskLabel = `Hauling ${seam.oreLabel} to Town`;
            const dropChest = storage.getOverworldChests()[0];
            v.targetTx = dropChest ? dropChest.tx : TOWN_CENTER_TX + 0.4;
            v.targetTy = dropChest ? dropChest.ty + 0.5 : TOWN_CENTER_TY + 0.6;
            this.emit();
          }
          break;
        }

        case 'cave_return': {
          const arrived = moveOnRoad(v, v.targetTx, v.targetTy, 2.2);
          if (arrived) {
            const carried = v.carryItem;
            const seam = this.claimedCaveSeams.find((s) => s.caveId === v.targetCaveId);
            v.carryItem = null;
            v.targetCaveId = null;
            if (carried) {
              v.roleSkills.mine += 12;
              const left = storage.addItemToTownChests(carried.itemId, carried.count);
              events.push({
                type: 'gathered_resource',
                villagerId: v.id,
                villagerName: v.name,
                tx: v.tx,
                ty: v.ty,
                itemId: carried.itemId,
                count: carried.count,
                drops: left > 0 ? [{ itemId: carried.itemId, count: left }] : [],
                message: `${v.name} hauled ${carried.count}× ${getItemDef(carried.itemId).name} from ${seam?.caveName ?? 'a cave'} into Town Storage!`,
              });
            }
            v.activity = 'idle';
            v.taskLabel = 'Resting at Camp';
            v.idleTimer = 3.5;
            this.emit();
          }
          break;
        }

        case 'trade_fetch_cart': {
          if (!diplomacy || !livestock || !v.activeTradeOrderId) {
            livestock?.clearHitchFollowersForVillager(v.id);
            v.activity = 'idle';
            v.activeTradeOrderId = null;
            v.idleTimer = 0.6;
            break;
          }
          const order = diplomacy.pendingPlayerOrders.find((o) => o.id === v.activeTradeOrderId);
          if (!order) {
            livestock.clearHitchFollowersForVillager(v.id);
            v.activeTradeOrderId = null;
            v.targetBuildingId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const cartBld = (v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined)
            ?? (order.stagedCartIds?.[0] ? buildings.get(order.stagedCartIds[0]) : undefined);
          if (!cartBld || buildings.getBuildingHp(cartBld) <= 0) {
            diplomacy.cancelPlayerTradeOrder(order.id, livestock);
            v.activeTradeOrderId = null;
            v.targetBuildingId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const arrived = moveOnRoad(v, cartBld.tx + 1.0, cartBld.ty + 1.4, 2.25);
          if (arrived) {
            diplomacy.markOrderCartsFetched(order.id);
            const firstAnimal = order.stagedAnimalIds?.[0];
            if (firstAnimal) {
              v.activity = 'trade_hitch_animals';
              v.targetAnimalId = firstAnimal;
              v.targetBuildingId = null;
              v.taskLabel = 'Hitching Draft Animals';
            } else {
              const mkt = getActiveMarketBuildings(buildings)[0];
              v.activity = 'trade_load_cart';
              v.targetBuildingId = mkt?.id ?? null;
              v.targetAnimalId = null;
              v.workTimer = 1.1;
              v.taskLabel = 'Pushing Cart to Market';
            }
            this.emit();
          }
          break;
        }

        case 'trade_hitch_animals': {
          if (!diplomacy || !livestock || !v.activeTradeOrderId) {
            livestock?.clearHitchFollowersForVillager(v.id);
            v.activity = 'idle';
            v.activeTradeOrderId = null;
            v.targetAnimalId = null;
            v.idleTimer = 0.6;
            break;
          }
          const order = diplomacy.pendingPlayerOrders.find((o) => o.id === v.activeTradeOrderId);
          if (!order) {
            livestock.clearHitchFollowersForVillager(v.id);
            v.activeTradeOrderId = null;
            v.targetAnimalId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const animal = v.targetAnimalId ? livestock.getById(v.targetAnimalId) : undefined;
          if (!animal || !animal.owned || animal.inTransitCaravanId) {
            const nextId = (order.stagedAnimalIds ?? []).find(
              (id) => !(order.stagedHitchedIds ?? []).includes(id) && id !== v.targetAnimalId,
            );
            if (nextId) {
              v.targetAnimalId = nextId;
            } else {
              const mkt = getActiveMarketBuildings(buildings)[0];
              v.activity = 'trade_load_cart';
              v.targetBuildingId = mkt?.id ?? null;
              v.targetAnimalId = null;
              v.workTimer = 1.2;
              v.taskLabel = 'Leading Team to Market';
            }
            break;
          }
          const dist = Math.hypot(animal.tx - v.tx, animal.ty - v.ty);
          if (dist > 1.35) {
            moveOnRoad(v, animal.tx, animal.ty, 2.35);
          } else {
            const nextAnimal = diplomacy.markOrderAnimalHitched(order.id, animal.id, v.id, livestock);
            if (nextAnimal) {
              v.targetAnimalId = nextAnimal;
              v.taskLabel = 'Hitching Next Animal';
            } else {
              const mkt = getActiveMarketBuildings(buildings)[0];
              v.activity = 'trade_load_cart';
              v.targetBuildingId = mkt?.id ?? null;
              v.targetAnimalId = null;
              v.workTimer = 1.2;
              v.taskLabel = 'Leading Team to Market';
            }
            this.emit();
          }
          break;
        }

        case 'trade_load_cart': {
          if (!diplomacy || !livestock || !v.activeTradeOrderId) {
            livestock?.clearHitchFollowersForVillager(v.id);
            v.activity = 'idle';
            v.activeTradeOrderId = null;
            v.idleTimer = 0.8;
            break;
          }
          const order = diplomacy.pendingPlayerOrders.find((o) => o.id === v.activeTradeOrderId);
          if (!order) {
            livestock.clearHitchFollowersForVillager(v.id);
            v.activeTradeOrderId = null;
            v.targetBuildingId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const mkt = (v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined) ?? getActiveMarketBuildings(buildings)[0];
          if (!mkt) {
            diplomacy.cancelPlayerTradeOrder(order.id, livestock);
            v.activeTradeOrderId = null;
            v.activity = 'idle';
            v.idleTimer = 1.0;
            break;
          }
          const traderPerks = getTraderPerks(v.roleSkills.trade);
          const pushSpd = (order.handPushed ? 1.8 : 2.2) * (1 + (traderPerks.level - 1) * 0.08);
          const arrived = moveOnRoad(v, mkt.tx + 1.0, mkt.ty + 2.3, pushSpd);
          if (arrived) {
            v.workTimer -= dt * traderPerks.loadSpeedMult;
            v.taskLabel =
              order.transportMode === 'sea'
                ? 'Loading Cargo onto Ship…'
                : order.handPushed
                  ? 'Loading Boxes onto Cart…'
                  : 'Loading Cargo into Cart…';
            if (v.workTimer > 0) break;
            const res = diplomacy.launchNpcTradeCaravan(
              v.activeTradeOrderId,
              { id: v.id, name: v.name, gender: v.gender, tintHex: v.tintHex, tradeRank: traderPerks.level },
              buildings,
              storage,
              livestock,
              0,
              v.tx,
              v.ty,
            );
            v.activeTradeOrderId = null;
            v.targetBuildingId = null;
            if (res.ok && res.caravan) {
              v.activity = 'trade_caravan';
              v.activeCaravanId = res.caravan.id;
              const escortCount = order.requestedEscorts ?? 0;
              let escortNote = '';
              if (escortCount > 0) {
                const claimed = this.claimEscortsForCaravan(escortCount, res.caravan.id, res.caravan.cityName);
                if (claimed.length > 0) {
                  diplomacy.attachEscortsToCaravan(res.caravan.id, claimed);
                  escortNote = ` · ${claimed.length} Escort${claimed.length === 1 ? '' : 's'}`;
                }
              }
              const cargoSummary = res.caravan.cargo.map((it) => `${it.count}× ${getItemDef(it.itemId).name}`).join(', ');
              v.taskLabel =
                res.caravan.transportMode === 'sea'
                  ? `Sailing Ship → ${res.caravan.cityName}`
                  : res.caravan.handPushed
                    ? `Pushing Cart → ${res.caravan.cityName}`
                    : `Leading Caravan → ${res.caravan.cityName}`;
              events.push({
                type: 'hauled_material',
                villagerId: v.id,
                villagerName: v.name,
                tx: v.tx,
                ty: v.ty,
                message: `${v.name} launched a ${res.caravan.transportMode === 'sea' ? 'Merchant Ship' : 'Caravan'} (${cargoSummary}) to ${res.caravan.cityName}${res.caravan.transportMode === 'sea' ? ' across the Highland Ocean' : res.caravan.handPushed ? ' — pushing cart by hand!' : ` (${res.caravan.packDonkeys ?? 0} Donkeys, ${res.caravan.draftHorses ?? 0} Horses)`}${escortNote}!`,
              });
              this.emit();
            } else {
              livestock.clearHitchFollowersForVillager(v.id);
              v.activity = 'idle';
              v.taskLabel = res.reason ?? 'Resting at Camp';
              v.idleTimer = 1.5;
            }
          }
          break;
        }

        case 'market_stock_pickup': {
          const chest = v.targetChestId ? storage.getChest(v.targetChestId) : undefined;
          const mkt = v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined;
          if (!chest || !mkt || !diplomacy || !v.carryItem) {
            v.carryItem = null;
            v.targetChestId = null;
            v.targetBuildingId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const chestTx = chest.scene === 'overworld' ? chest.tx : TOWN_CENTER_TX - 1.2;
          const chestTy = chest.scene === 'overworld' ? chest.ty + 0.5 : TOWN_CENTER_TY - 0.5;
          const arrived = moveOnRoad(v, chestTx, chestTy, 2.15);
          if (arrived) {
            const rule = diplomacy.getMarketStockRules().find((r) => r.itemId === v.carryItem!.itemId && r.enabled);
            if (!rule) {
              v.carryItem = null;
              v.activity = 'idle';
              break;
            }
            const totalInTown = storage.getTownChestItemCount(rule.itemId);
            const excess = Math.max(0, totalInTown - rule.keepInTown);
            const cap = 6 + donkeyHaulBonus;
            const taken = excess > 0 ? storage.removeItemFromChest(chest.id, rule.itemId, Math.min(cap, excess)) : 0;
            if (taken > 0) {
              v.carryItem = { itemId: rule.itemId, count: taken };
              v.activity = 'market_stock_deliver';
              v.taskLabel = `Stocking ${taken}× ${getItemDef(rule.itemId).name}`;
            } else {
              v.carryItem = null;
              v.targetChestId = null;
              v.targetBuildingId = null;
              v.activity = 'idle';
              v.idleTimer = 1.0;
            }
          }
          break;
        }

        case 'market_stock_deliver': {
          const mkt = v.targetBuildingId ? buildings.get(v.targetBuildingId) : undefined;
          if (!mkt || !v.carryItem) {
            if (v.carryItem) storage.addItemToTownChests(v.carryItem.itemId, v.carryItem.count);
            v.carryItem = null;
            v.targetBuildingId = null;
            v.targetChestId = null;
            v.activity = 'idle';
            v.idleTimer = 0.8;
            break;
          }
          const arrived = moveOnRoad(v, mkt.tx + 1.0, mkt.ty + 2.3, 2.15);
          if (arrived) {
            const carried = v.carryItem;
            v.carryItem = null;
            v.targetBuildingId = null;
            v.targetChestId = null;
            const chestId = getMarketChestId(mkt.id);
            storage.ensureBuiltInChest(chestId, 'Market Depot Chest', mkt.tx + 1.0, mkt.ty + 1.0);
            const left = storage.addItemToChest(chestId, carried.itemId, carried.count);
            if (left > 0) storage.addItemToTownChests(carried.itemId, left);
            v.roleSkills.trade += 5;
            v.activity = 'idle';
            v.taskLabel = 'Market Stocked';
            v.idleTimer = 1.2;
            this.emit();
          }
          break;
        }

        case 'seek_infirmary': {
          if (!v.ailment) {
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.taskLabel = 'Recovered!';
            v.idleTimer = 1.0;
            break;
          }
          const inf = v.targetBuildingId ? buildings.get(v.targetBuildingId) : infirmaries[0];
          if (!inf || inf.tier < 1 || inf.state === 'building' || buildings.getBuildingHp(inf) <= 0) {
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.idleTimer = 1.0;
            break;
          }
          const aDef = AILMENT_DEFS[v.ailment.kind];
          v.taskLabel = `Resting at Infirmary (${aDef.name} ${Math.round(v.ailment.progress)}%)`;
          moveOnRoad(v, inf.tx + 2.0, inf.ty + 4.5, 1.6);
          break;
        }

        case 'heal_fetch_meds': {
          const chest = v.targetChestId ? storage.getChest(v.targetChestId) : undefined;
          const patient = v.targetPatientId ? this.getById(v.targetPatientId) : undefined;
          if (!chest || !patient || (!patient.ailment && patient.hp >= patient.maxHp) || !v.carryItem) {
            v.carryItem = null;
            v.targetChestId = null;
            v.targetPatientId = null;
            v.activity = 'idle';
            v.idleTimer = 0.6;
            break;
          }
          const chestTx = chest.scene === 'overworld' ? chest.tx : TOWN_CENTER_TX - 1.2;
          const chestTy = chest.scene === 'overworld' ? chest.ty + 0.5 : TOWN_CENTER_TY - 0.5;
          const arrived = moveOnRoad(v, chestTx, chestTy, 2.35);
          if (arrived) {
            const medId = v.carryItem.itemId;
            const taken = storage.removeItemFromChest(chest.id, medId, 1);
            if (taken > 0) {
              v.carryItem = { itemId: medId, count: 1 };
              v.taskLabel = `Bringing ${getItemDef(medId).name} to ${patient.name}`;
            } else {
              v.carryItem = null;
              v.taskLabel = `Tending ${patient.name}`;
            }
            const perks = getHealerPerks(v.roleSkills.healer);
            v.activity = 'heal_treat_patient';
            v.targetChestId = null;
            v.workTimer = 1.8 / (perks.triageSpeedMult * this.getWorkSpeed(v, 'healer', perkWorkMult));
            this.emit();
          }
          break;
        }

        case 'heal_treat_patient': {
          const patient = v.targetPatientId ? this.getById(v.targetPatientId) : undefined;
          if (!patient || (!patient.ailment && patient.hp >= patient.maxHp)) {
            if (v.carryItem && v.carryItem.count > 0) {
              const left = storage.addItemToTownChests(v.carryItem.itemId, v.carryItem.count);
              if (left > 0 && infirmaries[0]) {
                storage.addItemToChest(getInfirmaryChestId(infirmaries[0].id), v.carryItem.itemId, left);
              }
            }
            v.carryItem = null;
            v.targetPatientId = null;
            v.activity = 'idle';
            v.idleTimer = 0.6;
            break;
          }
          const dist = Math.hypot(patient.tx - v.tx, patient.ty - v.ty);
          if (dist > 1.45) {
            moveOnRoad(v, patient.tx, patient.ty, 2.45);
          } else {
            const nearInf = infirmaries.some((b) => Math.hypot(b.tx + 2.0 - patient.tx, b.ty + 2.0 - patient.ty) <= 5.5);
            const infBoost = nearInf ? 1.5 : 1.0;
            v.workTimer -= dt * infBoost;
            v.facing = facingFromDelta(patient.tx - v.tx, patient.ty - v.ty);
            v.taskLabel = v.carryItem ? `Administering ${getItemDef(v.carryItem.itemId).name}` : `Tending ${patient.name}`;
            if (v.workTimer <= 0) {
              const perks = getHealerPerks(v.roleSkills.healer);
              const carried = v.carryItem && v.carryItem.count > 0 ? v.carryItem : null;
              v.carryItem = null;
              v.targetPatientId = null;
              if (carried) {
                const res = this.treatVillagerWithItem(patient.id, carried.itemId, perks.extraImmunitySec);
                if (Math.random() < perks.saveDoseChance) {
                  const destInf = infirmaries[0];
                  if (destInf) {
                    storage.ensureBuiltInChest(getInfirmaryChestId(destInf.id), 'Medicine Cabinet', destInf.tx + 2, destInf.ty + 2);
                    storage.addItemToChest(getInfirmaryChestId(destInf.id), carried.itemId, 1);
                  } else {
                    storage.addItemToTownChests(carried.itemId, 1);
                  }
                }
                v.roleSkills.healer += res.cured ? 18 : 12;
                events.push({
                  type: 'villager_cured',
                  villagerId: patient.id,
                  villagerName: patient.name,
                  tx: patient.tx,
                  ty: patient.ty,
                  message: `${v.name}: ${res.message}`,
                });
              } else {
                // Bare-handed triage/stabilization (buys critical time even without potions!)
                const oldHp = patient.hp;
                patient.hp = Math.min(patient.maxHp, patient.hp + perks.hpRestore);
                v.roleSkills.healer += 10;
                if (patient.ailment) {
                  const aDef = AILMENT_DEFS[patient.ailment.kind];
                  const red = perks.progressReduction * (nearInf ? 1.35 : 1.0);
                  patient.ailment.progress = Math.max(0, patient.ailment.progress - red);
                  patient.ailment.stabilizedTimerSec = 24;
                  if (patient.ailment.progress <= 0) {
                    patient.ailment = null;
                    patient.immunityTimerSec = 150 + perks.extraImmunitySec;
                    if (patient.activity === 'seek_infirmary') {
                      patient.activity = 'idle';
                      patient.taskLabel = 'Fully Recovered!';
                    }
                    events.push({
                      type: 'villager_cured',
                      villagerId: patient.id,
                      villagerName: patient.name,
                      ailmentName: aDef.name,
                      tx: patient.tx,
                      ty: patient.ty,
                      message: `${v.name} nursed ${patient.name} back to health from ${aDef.name}!`,
                    });
                  } else {
                    events.push({
                      type: 'villager_cured',
                      villagerId: patient.id,
                      villagerName: patient.name,
                      ailmentName: aDef.name,
                      tx: patient.tx,
                      ty: patient.ty,
                      message: `${v.name} stabilized ${patient.name}'s ${aDef.name} (+${Math.round(patient.hp - oldHp)} HP).`,
                    });
                  }
                }
              }
              v.activity = 'idle';
              v.taskLabel = 'Finished Treatment';
              v.idleTimer = 1.0;
              this.emit();
            }
          }
          break;
        }

        case 'heal_brew_meds': {
          const inf = v.targetBuildingId ? buildings.get(v.targetBuildingId) : infirmaries[0];
          if (!inf || inf.tier < 1 || inf.state === 'building') {
            v.activity = 'idle';
            v.targetBuildingId = null;
            v.idleTimer = 1.0;
            break;
          }
          const arrived = moveOnRoad(v, inf.tx + 2.0, inf.ty + 4.5, 2.0);
          if (arrived) {
            v.workTimer -= dt;
            v.taskLabel = 'Brewing Herbal Poultices…';
            if (v.workTimer <= 0) {
              const berryChest = storage.findChestWithItem('wild_berries');
              const mushChest = storage.findChestWithItem('red_mushroom');
              if (
                berryChest &&
                mushChest &&
                storage.getTownChestItemCount('wild_berries') >= 2 &&
                storage.getTownChestItemCount('red_mushroom') >= 1
              ) {
                storage.removeItemFromChest(berryChest.id, 'wild_berries', 2);
                storage.removeItemFromChest(mushChest.id, 'red_mushroom', 1);
                const cabId = getInfirmaryChestId(inf.id);
                storage.ensureBuiltInChest(cabId, 'Medicine Cabinet', inf.tx + 2, inf.ty + 2);
                const left = storage.addItemToChest(cabId, 'herbal_poultice', 2);
                if (left > 0) storage.addItemToTownChests('herbal_poultice', left);
                v.roleSkills.healer += 8;
                events.push({
                  type: 'healer_brewed',
                  villagerId: v.id,
                  villagerName: v.name,
                  itemId: 'herbal_poultice',
                  count: 2,
                  tx: inf.tx + 2,
                  ty: inf.ty + 4,
                  message: `${v.name} brewed 2× Herbal Poultices at the ${buildings.getCurrentTierDef(inf).name}!`,
                });
              }
              v.activity = 'idle';
              v.targetBuildingId = null;
              v.taskLabel = 'On Duty at Infirmary';
              v.idleTimer = 2.0;
              this.emit();
            }
          }
          break;
        }

        case 'idle':
        default: {
          // Gently walk toward idle spot first
          const distToIdle = Math.hypot(v.targetTx - v.tx, v.targetTy - v.ty);
          if (distToIdle > 0.35) {
            this.moveToward(v, v.targetTx, v.targetTy, 1.75, dt, resolveMove);
          }
          v.idleTimer -= dt;
          if (v.idleTimer <= 0) {
            if (
              raidAlert?.phase === 'warning' &&
              (isDedicatedDefender || this.taskPriorities.guard === 'high') &&
              raidAlert.rallyTx !== undefined &&
              raidAlert.rallyTy !== undefined
            ) {
              const rdx = raidAlert.rallyTx - TOWN_CENTER_TX;
              const rdy = raidAlert.rallyTy - TOWN_CENTER_TY;
              const rlen = Math.max(0.01, Math.hypot(rdx, rdy));
              v.targetTx = TOWN_CENTER_TX + (rdx / rlen) * 7;
              v.targetTy = TOWN_CENTER_TY + (rdy / rlen) * 7;
              v.taskLabel = v.duty === 'soldier' ? 'Holding Front Line!' : 'Rallying to Defend!';
              v.idleTimer = 2.0;
              break;
            }
            if (isDedicatedDefender) {
              const station = this.pickDefenseStationFor(v, buildings);
              if (station) {
                v.assignedDefenseId = station.id;
                v.targetTx = station.tx;
                v.targetTy = station.ty;
                v.taskLabel = station.label;
                v.idleTimer = 4.0;
              } else {
                const spot = CAMP_IDLE_SPOTS[Math.floor(Math.random() * CAMP_IDLE_SPOTS.length)];
                v.targetTx = spot.tx + (Math.random() - 0.5) * 4.5;
                v.targetTy = spot.ty + (Math.random() - 0.5) * 4.5;
                v.taskLabel = v.duty === 'soldier' ? 'Patrolling Perimeter' : 'On Guard Patrol';
                v.idleTimer = 3.0;
              }
              break;
            }
            if (v.duty === 'healer' && this.assignHealTask(v, buildings, storage, perkWorkMult, true)) {
              break;
            }
            if (v.duty === 'rancher' && livestock && this.assignLivestockTask(v, livestock, storage, perkWorkMult)) {
              break;
            }
            if (v.duty === 'trader' && diplomacy && this.assignTradeTask(v, buildings, storage, diplomacy, livestock)) {
              break;
            }
            if (v.duty === 'scout' && this.assignScoutTask(v, settlementPerks?.pickUnexploredScoutTarget)) {
              break;
            }
            if (v.duty === 'fisher' && this.assignFishTask(v, settlementPerks?.findNearestFishingSpot)) {
              break;
            }
            const assigned = this.pickNextTaskForVillager(
              v,
              buildings,
              farm,
              storage,
              enemies,
              raidActive,
              perkWorkMult,
              livestock,
              diplomacy,
              settlementPerks?.findNearestFishingSpot,
              settlementPerks?.pickUnexploredScoutTarget,
            );
            if (!assigned) {
              // Pick a cozy stroll spot around camp
              const spot = CAMP_IDLE_SPOTS[Math.floor(Math.random() * CAMP_IDLE_SPOTS.length)];
              v.targetTx = spot.tx + (Math.random() - 0.5) * 1.4;
              v.targetTy = spot.ty + (Math.random() - 0.5) * 1.4;
              v.taskLabel = 'Strolling around Camp';
              v.idleTimer = 3.2 + Math.random() * 2.4;
            }
          }
          break;
        }
      }
    }

    return events;
  }

  private assignHealTask(
    v: VillagerRecord,
    buildings: BuildingManager,
    storage: StorageManager,
    perkWorkMult: number,
    isDedicatedHealer: boolean,
  ): boolean {
    const infirmaries = getActiveInfirmaryBuildings(buildings);
    // 1. Find most urgent patient (afflicted sorted by highest progress, else wounded < 75% HP)
    const patients = this.getResidents()
      .filter((p) => p.id !== v.id && !p.inCaveId && p.activity !== 'trade_caravan' && p.activity !== 'trade_escort')
      .filter((p) => p.ailment !== null || p.hp < p.maxHp * 0.75)
      .sort((a, b) => {
        if (a.ailment && b.ailment) return b.ailment.progress - a.ailment.progress;
        if (a.ailment) return -1;
        if (b.ailment) return 1;
        return a.hp / a.maxHp - b.hp / b.maxHp;
      });

    if (patients.length > 0) {
      const patient = patients[0];
      const available: Partial<Record<ItemId, number>> = {};
      const medChestMap = new Map<ItemId, string>();
      const candidateChests = [
        ...infirmaries.map((inf) => storage.getChest(getInfirmaryChestId(inf.id))).filter((c): c is NonNullable<typeof c> => Boolean(c)),
        ...storage.getTownChests(),
      ];
      for (const id of MEDICINE_ITEM_IDS) {
        let total = 0;
        for (const ch of candidateChests) {
          for (const s of ch.slots) {
            if (s && s.itemId === id && s.count > 0) {
              total += s.count;
              if (!medChestMap.has(id)) medChestMap.set(id, ch.id);
            }
          }
        }
        if (total > 0) available[id] = total;
      }

      const bestMed = pickBestMedicineForAilment(patient.ailment?.severity ?? 1, available);
      const medChestId = bestMed ? medChestMap.get(bestMed) : undefined;
      if (bestMed && medChestId) {
        v.activity = 'heal_fetch_meds';
        v.targetChestId = medChestId;
        v.targetPatientId = patient.id;
        v.carryItem = { itemId: bestMed, count: 0 };
        v.taskLabel = `Fetching ${getItemDef(bestMed).name}`;
        return true;
      }

      // Bare-handed triage / stabilization when no medicine is stocked
      const perks = getHealerPerks(v.roleSkills.healer);
      v.activity = 'heal_treat_patient';
      v.targetPatientId = patient.id;
      v.targetChestId = null;
      v.carryItem = null;
      v.workTimer = 2.0 / (perks.triageSpeedMult * this.getWorkSpeed(v, 'healer', perkWorkMult));
      v.taskLabel = `Tending ${patient.name}`;
      return true;
    }

    // 2. Idle dedicated Healers auto-brew Herbal Poultices at T2 Apothecary (or T1 if Master rank)
    if (isDedicatedHealer && infirmaries.length > 0) {
      const inf = infirmaries[0];
      const perks = getHealerPerks(v.roleSkills.healer);
      if (inf.tier >= 2 || perks.canAutoBrewAtT1) {
        const cab = storage.getChest(getInfirmaryChestId(inf.id));
        const stockedPoultices =
          storage.getTownChestItemCount('herbal_poultice') +
          (cab ? cab.slots.reduce((sum, s) => sum + (s?.itemId === 'herbal_poultice' ? s.count : 0), 0) : 0);
        if (
          stockedPoultices < 6 &&
          storage.getTownChestItemCount('wild_berries') >= 2 &&
          storage.getTownChestItemCount('red_mushroom') >= 1
        ) {
          v.activity = 'heal_brew_meds';
          v.targetBuildingId = inf.id;
          v.workTimer = 4.5 / this.getWorkSpeed(v, 'healer', perkWorkMult);
          v.taskLabel = 'Brewing Herbal Poultices';
          return true;
        }
      }
      // Station dedicated Healer calmly beside the active Infirmary
      const dx = inf.tx + 2.0 - v.tx;
      const dy = inf.ty + 4.6 - v.ty;
      if (Math.hypot(dx, dy) > 1.2) {
        v.targetTx = inf.tx + 2.0;
        v.targetTy = inf.ty + 4.6;
        v.taskLabel = 'On Duty at Infirmary';
        v.idleTimer = 3.5;
        return true;
      }
    }
    return false;
  }

  private assignLivestockTask(
    v: VillagerRecord,
    livestock: LivestockManager,
    storage: StorageManager,
    perkWorkMult: number,
  ): boolean {
    const owned = livestock.getOwnedAnimals().filter((a) => !a.inTransitCaravanId);
    if (owned.length === 0) return false;
    // 1. Collect ready eggs / wool / milk
    const ready = owned.find((a) => a.produceReady);
    if (ready) {
      v.activity = 'livestock_collect';
      v.targetAnimalId = ready.id;
      v.workTimer = 0.8 / this.getWorkSpeed(v, 'livestock', perkWorkMult);
      v.taskLabel = `Collecting from ${ready.name}`;
      return true;
    }
    // 2. Feed hungry animals using Town Storage feed/crops
    const hungry = owned.find((a) => a.hunger < 55);
    if (hungry) {
      const hasFeed = LIVESTOCK_DEFS[hungry.species].feeds.some((fid) => storage.findChestWithItem(fid));
      if (hasFeed) {
        v.activity = 'livestock_feed';
        v.targetAnimalId = hungry.id;
        v.workTimer = 0.85 / this.getWorkSpeed(v, 'livestock', perkWorkMult);
        v.taskLabel = `Feeding ${hungry.name}`;
        return true;
      }
    }
    // 3. Groom/tend animals below 85 happiness
    const unhappy = owned.find((a) => a.happiness < 85);
    if (unhappy) {
      v.activity = 'livestock_tend';
      v.targetAnimalId = unhappy.id;
      v.workTimer = 1.0 / this.getWorkSpeed(v, 'livestock', perkWorkMult);
      v.taskLabel = `Grooming ${unhappy.name}`;
      return true;
    }
    return false;
  }

  private assignTradeTask(
    v: VillagerRecord,
    buildings: BuildingManager,
    storage: StorageManager,
    diplomacy: DiplomacyManager,
    livestock?: LivestockManager,
  ): boolean {
    const markets = getActiveMarketBuildings(buildings);
    if (markets.length === 0) return false;
    const mkt = markets[0];

    // 1. Queued City Request trade orders -> ships skip cart/animal hitching; land carts stage physically!
    const order = diplomacy.getClaimablePlayerOrder(v.id);
    if (order && livestock) {
      if (order.transportMode === 'sea') {
        order.assignedVillagerId = v.id;
        v.activeTradeOrderId = order.id;
        v.targetBuildingId = mkt.id;
        v.targetAnimalId = null;
        v.activity = 'trade_load_cart';
        v.workTimer = 1.6;
        v.taskLabel = 'Loading Merchant Ship';
        return true;
      }
      const staged = diplomacy.beginOrderStaging(order.id, v.id, buildings, storage, livestock);
      if (staged.ok) {
        v.activeTradeOrderId = order.id;
        v.targetBuildingId = staged.cartIds[0] ?? mkt.id;
        v.targetAnimalId = null;
        v.activity = 'trade_fetch_cart';
        v.taskLabel = staged.handPushed ? 'Fetching Cart (Hand-Push)' : 'Fetching Trade Cart';
        return true;
      }
    }

    // 2. Market Chest NPC stocking rules -> haul excess from Town Chests into Market Chest!
    for (const rule of diplomacy.getMarketStockRules()) {
      if (!rule.enabled) continue;
      const inTown = storage.getTownChestItemCount(rule.itemId);
      if (inTown <= rule.keepInTown) continue;
      const srcChest = storage.findChestWithItem(rule.itemId);
      if (!srcChest) continue;
      const mktChest = storage.ensureBuiltInChest(
        getMarketChestId(mkt.id),
        'Market Depot Chest',
        mkt.tx + 1.0,
        mkt.ty + 1.0,
      );
      const hasRoom = mktChest.slots.some(
        (s) => s === null || (s.itemId === rule.itemId && s.count < getItemDef(rule.itemId).maxStack),
      );
      if (!hasRoom) continue;
      v.activity = 'market_stock_pickup';
      v.targetChestId = srcChest.id;
      v.targetBuildingId = mkt.id;
      v.carryItem = { itemId: rule.itemId, count: 0 };
      v.taskLabel = `Fetching ${getItemDef(rule.itemId).name} for Market`;
      return true;
    }
    return false;
  }

  private assignFishTask(
    v: VillagerRecord,
    findSpot?: VillagerSettlementPerks['findNearestFishingSpot'],
  ): boolean {
    const spot = findSpot?.(v.tx, v.ty);
    if (!spot) return false;
    v.activity = 'fish_travel';
    v.targetTx = spot.tx;
    v.targetTy = spot.ty;
    v.targetBuildingId = spot.dockBuildingId ?? null;
    v.taskLabel = spot.onDock ? 'Heading to Lake Dock' : 'Heading to Fish';
    return true;
  }

  private assignScoutTask(
    v: VillagerRecord,
    pickTarget?: VillagerSettlementPerks['pickUnexploredScoutTarget'],
  ): boolean {
    if (!pickTarget) return false;
    const target = pickTarget(v.tx, v.ty);
    if (!target) return false;
    v.activity = 'scout_explore';
    v.targetTx = target.tx;
    v.targetTy = target.ty;
    v.scoutRevealTimerSec = 0;
    v.navPath = null;
    v.taskLabel = 'Scouting the Frontier';
    return true;
  }

  private pickNextTaskForVillager(
    v: VillagerRecord,
    buildings: BuildingManager,
    farm: FarmManager,
    storage: StorageManager,
    enemies: EnemyManager,
    raidActive = false,
    perkWorkMult = 1.0,
    livestock?: LivestockManager,
    diplomacy?: DiplomacyManager,
    findFishingSpot?: VillagerSettlementPerks['findNearestFishingSpot'],
    pickUnexploredScoutTarget?: VillagerSettlementPerks['pickUnexploredScoutTarget'],
  ): boolean {
    const tiers: TaskPriority[] = ['high', 'normal'];
    for (const tier of tiers) {
      for (const cat of ['guard', 'heal', 'build', 'trade', 'mine', 'livestock', 'fish', 'scout', 'farm', 'gather'] as TownTaskCategory[]) {
        if (this.taskPriorities[cat] !== tier) continue;
        if (cat === 'heal') {
          if (this.assignHealTask(v, buildings, storage, perkWorkMult, false)) {
            return true;
          }
        } else if (cat === 'scout') {
          if (this.assignScoutTask(v, pickUnexploredScoutTarget)) {
            return true;
          }
        } else if (cat === 'fish') {
          if (this.assignFishTask(v, findFishingSpot)) {
            return true;
          }
        } else if (cat === 'trade') {
          if (diplomacy && this.assignTradeTask(v, buildings, storage, diplomacy, livestock)) {
            return true;
          }
        } else if (cat === 'livestock') {
          if (livestock && this.assignLivestockTask(v, livestock, storage, perkWorkMult)) {
            return true;
          }
        } else if (cat === 'guard') {
          const threat = this.findTownThreat(v, enemies, raidActive);
          if (threat) {
            v.activity = 'guard_fight';
            v.targetEnemyId = threat.id;
            v.taskLabel = threat.isRaider ? 'Repelling Raider!' : 'Defending Camp!';
            return true;
          }
        } else if (cat === 'build') {
          // 1. Active construction scaffolding -> grab hammer!
          const activeBuild = buildings.getAll().find((b) => b.state === 'building');
          if (activeBuild) {
            v.activity = 'build_hammer';
            v.targetBuildingId = activeBuild.id;
            v.workTimer = 0.6;
            v.taskLabel = 'Building Structure';
            return true;
          }
          // 1b. Damaged or breached village structures -> hammer repairs!
          const damagedBld = buildings
            .getAll()
            .find((b) => b.state === 'damaged' && buildings.getBuildingHp(b) < buildings.getBuildingMaxHp(b));
          if (damagedBld) {
            v.activity = 'build_hammer';
            v.targetBuildingId = damagedBld.id;
            v.workTimer = 0.6;
            v.taskLabel = 'Repairing Structure';
            return true;
          }
          // 2. Staked plan needing materials that exist in Town Storage Chests -> haul!
          for (const bld of buildings.getAll()) {
            if (bld.state !== 'supplying') continue;
            const need = this.findMissingMaterialForBuilding(bld, buildings);
            if (!need) continue;
            const chest = storage.findChestWithItem(need.itemId);
            if (chest) {
              v.activity = 'haul_pickup';
              v.targetBuildingId = bld.id;
              v.targetChestId = chest.id;
              v.taskLabel = `Fetching ${getItemDef(need.itemId).name}`;
              return true;
            }
          }
        } else if (cat === 'farm') {
          // 1. Harvest ripe crops first
          const ripe = farm.getAllPlots().find((p) => p.cropId && getCropStage(p) >= 3);
          if (ripe) {
            v.activity = 'farm_harvest';
            v.targetPlotKey = `${ripe.tileTx},${ripe.tileTy}`;
            v.workTimer = 0.9 / this.getWorkSpeed(v, 'farm', perkWorkMult);
            v.taskLabel = 'Harvesting Crops';
            return true;
          }
          // 2. Water dry farmland plots
          const dry = farm.getAllPlots().find((p) => p.wateredTimer <= 0);
          if (dry) {
            v.activity = 'farm_water';
            v.targetPlotKey = `${dry.tileTx},${dry.tileTy}`;
            v.workTimer = 0.75 / this.getWorkSpeed(v, 'farm', perkWorkMult);
            v.taskLabel = 'Watering Farmland';
            return true;
          }
        } else if (cat === 'mine') {
          if (this.claimedCaveSeams.length > 0) {
            const seam = this.claimedCaveSeams[this.caveSeamCursor++ % this.claimedCaveSeams.length];
            v.activity = 'cave_travel_to';
            v.targetCaveId = seam.caveId;
            v.targetTx = seam.entranceTx;
            v.targetTy = seam.entranceTy;
            v.taskLabel = `Heading to ${seam.caveName}`;
            return true;
          }
        } else if (cat === 'gather') {
          const spot = GATHER_SPOTS[this.gatherSpotCursor++ % GATHER_SPOTS.length];
          v.activity = 'gather_work';
          v.targetTx = spot.tx;
          v.targetTy = spot.ty;
          v.carryItem = { itemId: spot.itemId, count: 0 };
          v.workTimer = 3.0 / this.getWorkSpeed(v, 'gather', perkWorkMult);
          v.taskLabel = spot.itemId === 'timber_log' ? 'Gathering Timber' : 'Foraging Berries';
          return true;
        }
      }
    }
    return false;
  }

  private pickDefenseStationFor(
    v: VillagerRecord,
    buildings: BuildingManager,
  ): { id: string; tx: number; ty: number; label: string } | null {
    const preferredOrder: ReadonlyArray<BuildingInstance['defId']> =
      v.duty === 'soldier'
        ? ['ballista_tower', 'guard_post', 'watchtower']
        : ['watchtower', 'guard_post', 'ballista_tower'];

    for (const defId of preferredOrder) {
      const candidates = buildings
        .getAll()
        .filter((b) => b.defId === defId && b.tier >= 1 && b.state !== 'building' && buildings.getBuildingHp(b) > 0);
      if (candidates.length === 0) continue;
      // Prefer stations not yet claimed by another defender
      const claimedIds = new Set(
        this.villagers.filter((o) => o.id !== v.id && o.assignedDefenseId).map((o) => o.assignedDefenseId!),
      );
      const chosen = candidates.find((c) => !claimedIds.has(c.id)) ?? candidates[0];
      const tier = buildings.getCurrentTierDef(chosen);
      const cx = chosen.tx + tier.footprintTiles.w * 0.5;
      const cy = chosen.ty + tier.footprintTiles.h + 0.55;
      const label =
        defId === 'watchtower'
          ? 'Manning Watchtower'
          : defId === 'ballista_tower'
            ? 'Manning Heavy Ballista'
            : 'Guard Post Duty';
      return { id: chosen.id, tx: cx, ty: cy, label };
    }
    return null;
  }

  private findTownThreat(
    v: VillagerRecord,
    enemies: EnemyManager,
    raidActive = false,
    isDedicatedDefender = false,
  ): EnemyInstance | null {
    let best: EnemyInstance | null = null;
    let bestScore = Infinity;
    const townRadius = raidActive ? (isDedicatedDefender ? 28.0 : 24.0) : isDedicatedDefender ? 20.0 : 12.5;
    for (const e of enemies.enemies) {
      if (e.state === 'dead') continue;
      const dTown = Math.hypot(e.tx - TOWN_CENTER_TX, e.ty - TOWN_CENTER_TY);
      const dSelf = Math.hypot(e.tx - v.tx, e.ty - v.ty);
      if (dTown <= townRadius || dSelf <= 6.0) {
        // Prioritize active raid wave attackers over ambient wildlife
        const score = e.isRaider ? dSelf * 0.65 : dSelf;
        if (score < bestScore) {
          bestScore = score;
          best = e;
        }
      }
    }
    return best;
  }

  private findMissingMaterialForBuilding(
    inst: BuildingInstance,
    buildings: BuildingManager,
  ): { itemId: ItemId; remaining: number } | null {
    const nextTier = buildings.getNextTierDef(inst);
    if (!nextTier?.upgradeCost) return null;
    for (const req of nextTier.upgradeCost) {
      const have = inst.delivered[req.itemId] ?? 0;
      if (have < req.count) {
        return { itemId: req.itemId, remaining: req.count - have };
      }
    }
    return null;
  }

  private getBuildingApproachPoint(inst: BuildingInstance, buildings: BuildingManager): { tx: number; ty: number } {
    const def = BUILDING_DEFS[inst.defId];
    const tier = buildings.getCurrentTierDef(inst);
    const cx = def.placeableOnGrid ? inst.tx + tier.footprintTiles.w / 2 : inst.tx;
    const cy = def.placeableOnGrid ? inst.ty + tier.footprintTiles.h + 0.65 : inst.ty + 1.45;
    return { tx: cx, ty: cy };
  }

  serialize(): VillagersSaveState {
    return {
      villagers: this.villagers
        .filter((v) => v.temporaryAllyTimer === undefined)
        .map((v) => ({
        id: v.id,
        name: v.name,
        gender: v.gender,
        lifeStage: v.lifeStage,
        trait: v.trait,
        status: v.status,
        homeBuildingId: v.homeBuildingId,
        tx: v.tx,
        ty: v.ty,
        facing: v.facing,
        hp: Math.round(v.hp),
        maxHp: v.maxHp,
        friendship: v.friendship,
        giftsReceived: v.giftsReceived,
        rescuedFromWild: v.rescuedFromWild,
        tintHex: v.tintHex,
        duty: v.duty,
        equipment: { weapon: v.equipment.weapon, armor: v.equipment.armor },
        spouseId: v.spouseId,
        parentIds: v.parentIds ? [v.parentIds[0], v.parentIds[1]] : undefined,
        mentorshipFocus: v.mentorshipFocus ?? undefined,
        ageSec: Math.round(v.ageSec),
        ailment: v.ailment ? { ...v.ailment } : null,
        immunityTimerSec: Math.round(v.immunityTimerSec),
        roleSkills: { ...v.roleSkills },
      })),
      taskPriorities: { ...this.taskPriorities },
      nextRecruitIndex: this.nextRecruitIndex,
      visitorArrivalTimer: this.visitorArrivalTimer,
      sicknessTimerSec: Math.round(this.sicknessTimerSec),
      claimedCaveSeams: this.claimedCaveSeams.map((s) => ({ ...s })),
      playerFamily: { ...this.playerFamily },
    };
  }

  deserialize(saved: VillagersSaveState | undefined): void {
    if (!saved || !Array.isArray(saved.villagers)) {
      this.reset();
      return;
    }
    this.villagers.length = 0;
    let maxChildNum = 0;
    for (const rec of saved.villagers) {
      this.villagers.push(this.createRecord(rec));
      const m = /^child-(\d+)$/.exec(rec.id);
      if (m) maxChildNum = Math.max(maxChildNum, parseInt(m[1], 10));
    }
    this.nextChildCounter = maxChildNum + 1;
    this.playerFamily = saved.playerFamily
      ? {
          homeBuildingId: typeof saved.playerFamily.homeBuildingId === 'string' ? saved.playerFamily.homeBuildingId : null,
          marriedAtPlayTimeSec:
            typeof saved.playerFamily.marriedAtPlayTimeSec === 'number' ? saved.playerFamily.marriedAtPlayTimeSec : undefined,
          spouseGiftCooldownSec: Math.max(0, Number(saved.playerFamily.spouseGiftCooldownSec ?? 0)),
          hearthBlessingTimerSec: Math.max(0, Number(saved.playerFamily.hearthBlessingTimerSec ?? 0)),
          childCooldownSec: Math.max(0, Number(saved.playerFamily.childCooldownSec ?? 0)),
          spouseFollowing: Boolean(saved.playerFamily.spouseFollowing),
        }
      : createDefaultPlayerFamilyState();
    this.taskPriorities = {
      build: saved.taskPriorities?.build ?? 'high',
      heal: saved.taskPriorities?.heal ?? 'high',
      farm: saved.taskPriorities?.farm ?? 'normal',
      livestock: saved.taskPriorities?.livestock ?? 'normal',
      trade: saved.taskPriorities?.trade ?? 'normal',
      fish: saved.taskPriorities?.fish ?? 'normal',
      gather: saved.taskPriorities?.gather ?? 'normal',
      mine: saved.taskPriorities?.mine ?? 'high',
      scout: saved.taskPriorities?.scout ?? 'off',
      guard: saved.taskPriorities?.guard ?? 'normal',
    };
    this.claimedCaveSeams = Array.isArray(saved.claimedCaveSeams) ? saved.claimedCaveSeams.map((s) => ({ ...s })) : [];
    this.caveSeamCursor = 0;
    this.nextRecruitIndex = Math.max(0, Math.floor(saved.nextRecruitIndex ?? 0));
    this.visitorArrivalTimer = typeof saved.visitorArrivalTimer === 'number' ? saved.visitorArrivalTimer : 10;
    this.sicknessTimerSec = typeof saved.sicknessTimerSec === 'number' ? saved.sicknessTimerSec : 140;
    this.emit();
  }
}

function facingFromDelta(dx: number, dy: number): FacingDir {
  if (Math.abs(dx) >= Math.abs(dy)) {
    return dx >= 0 ? 'SE' : 'NW';
  }
  return dy >= 0 ? 'SW' : 'NE';
}
