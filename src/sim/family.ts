import type { Season } from '../engine/palette';
import type { ItemId } from './items';
import type { VillagerLifeStage, VillagerTraitId } from './villagers';

/**
 * Pure TypeScript Player Marriage, Family, Home Ownership & Children Helpers (`src/sim/`).
 * Zero PixiJS or DOM dependencies — multiplayer-ready (`player:<playerId>` spouse identifiers)!
 */

export const LOCAL_PLAYER_ID = 'local-player';
export const PLAYER_SPOUSE_PREFIX = 'player:';
export const LOCAL_PLAYER_SPOUSE_ID = `${PLAYER_SPOUSE_PREFIX}${LOCAL_PLAYER_ID}`;

export const PLAYER_MARRIAGE_MIN_FRIENDSHIP = 80;
export const PLAYER_MARRIAGE_MIN_HEARTS = 4;
export const SPOUSE_GIFT_COOLDOWN_SEC = 180;
export const PLAYER_CHILD_COOLDOWN_SEC = 75;

export const HEARTH_BLESSING_DURATION_SEC = 300;
export const HEARTH_BLESSING_BONUS_ATK = 2;
export const HEARTH_BLESSING_XP_MULT = 1.15;
export const HEARTH_BLESSING_HP_REGEN_PER_SEC = 1.0;

export const CHILD_MENTORSHIP_XP_INTERVAL_SEC = 20;
export const CHILD_MENTORSHIP_XP_AMOUNT = 6;

export type ChildMentorshipFocus = 'build' | 'farm' | 'healer' | 'livestock' | 'trade' | 'fish' | 'gather' | 'guard';

export interface ChildMentorshipOption {
  readonly id: ChildMentorshipFocus;
  readonly label: string;
  readonly shortLabel: string;
}

export const CHILD_MENTORSHIP_OPTIONS: readonly ChildMentorshipOption[] = [
  { id: 'build', label: 'Builder', shortLabel: 'Build' },
  { id: 'farm', label: 'Farmer', shortLabel: 'Farm' },
  { id: 'healer', label: 'Healer', shortLabel: 'Heal' },
  { id: 'livestock', label: 'Rancher', shortLabel: 'Herd' },
  { id: 'trade', label: 'Trader', shortLabel: 'Trade' },
  { id: 'fish', label: 'Fisher', shortLabel: 'Fish' },
  { id: 'gather', label: 'Forester', shortLabel: 'Wood' },
  { id: 'guard', label: 'Guard', shortLabel: 'Guard' },
];

export interface PlayerFamilySaveState {
  homeBuildingId: string | null;
  marriedAtPlayTimeSec?: number;
  spouseGiftCooldownSec: number;
  hearthBlessingTimerSec: number;
  childCooldownSec: number;
  spouseFollowing: boolean;
}

export function createDefaultPlayerFamilyState(): PlayerFamilySaveState {
  return {
    homeBuildingId: null,
    spouseGiftCooldownSec: 0,
    hearthBlessingTimerSec: 0,
    childCooldownSec: 0,
    spouseFollowing: false,
  };
}

export function makePlayerSpouseId(playerId = LOCAL_PLAYER_ID): string {
  return `${PLAYER_SPOUSE_PREFIX}${playerId}`;
}

export function isPlayerSpouseId(id: string | null | undefined): boolean {
  return typeof id === 'string' && id.startsWith(PLAYER_SPOUSE_PREFIX);
}

export function getPlayerIdFromSpouseId(id: string | null | undefined): string | null {
  if (!isPlayerSpouseId(id) || !id) return null;
  return id.slice(PLAYER_SPOUSE_PREFIX.length) || null;
}

/** Strips HTML/control characters, trims whitespace, and caps length to 18 characters. */
export function sanitizeChildName(raw: string | undefined, fallback: string): string {
  if (!raw) return fallback;
  const cleaned = raw
    .replace(/[<>&"'`]/g, '')
    .replace(/[\x00-\x1f\x7f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 18);
  return cleaned.length > 0 ? cleaned : fallback;
}

export function pickSpouseCarePackage(
  trait: VillagerTraitId,
  playerHpRatio: number,
  hasSickResidents: boolean,
): { itemId: ItemId; count: number; quote: string } {
  if (hasSickResidents || trait === 'gentle_hands') {
    return {
      itemId: 'herbal_poultice',
      count: 2,
      quote: '"I dried fresh Highland herbs by the hearth — keep these poultices close for our neighbors and yourself."',
    };
  }
  if (playerHpRatio < 0.7) {
    return {
      itemId: 'root_stew',
      count: 1,
      quote: '"You look battered from the road! Eat this hot root stew before heading back out."',
    };
  }
  switch (trait) {
    case 'green_thumb':
      return {
        itemId: 'berry_tart',
        count: 2,
        quote: '"Baked two golden berry tarts straight from our harvest — sweet luck for the day ahead!"',
      };
    case 'stalwart_heart':
      return {
        itemId: 'roasted_meat',
        count: 2,
        quote: '"Seared thick frontier steaks over oak coals. Fight sharp out there, love!"',
      };
    case 'sturdy_mason':
      return {
        itemId: 'highland_omelet',
        count: 2,
        quote: '"Whipped up hot farmstead omelets to keep your hammer arm steady!"',
      };
    case 'keen_forester':
      return {
        itemId: 'highland_cheese',
        count: 1,
        quote: '"Packed a wedge of aged Highland cheese for the long trails — come home safe!"',
      };
  }
}

export function getSpouseDialogue(
  _spouseName: string,
  trait: VillagerTraitId,
  season: Season,
  weather: string,
  childrenNames: readonly string[],
  isFollowing: boolean,
  raidActive: boolean,
): string {
  if (raidActive) {
    return '"Stay behind my shield — we will hold our home and keep the children safe!"';
  }
  if (isFollowing) {
    return '"Right beside you, my love! Point the way and we will face the Highlands together."';
  }
  if (childrenNames.length > 0) {
    const names = childrenNames.join(' & ');
    if (weather === 'rain') {
      return `"Rain on the roof keeps ${names} cozy by the hearth. Stop by the fire whenever you need a Hearthside Blessing!"`;
    }
    return `"${names} ${childrenNames.length === 1 ? 'has' : 'have'} been asking about your adventures! I'm proud of the home we've built together."`;
  }
  if (season === 'winter') {
    return '"Winter frost bites hard outside, so I kept the stone hearth blazing for you. Come warm up anytime!"';
  }
  if (weather === 'rain') {
    return '"Nothing beats listening to Highland rain from our own doorstep. Ready whenever you want to head out!"';
  }
  switch (trait) {
    case 'gentle_hands':
      return '"Our home feels peaceful and bright today. Let me know if you want a Care Package or my company on the trail!"';
    case 'stalwart_heart':
      return '"My blade is sharp and our doorway is watched. Take me along whenever you want a sturdy partner beside you!"';
    case 'green_thumb':
      return '"The cottage garden looks wonderful this season! Stop by the hearth for a warm blessing before you work the fields."';
    default:
      return '"Every beam we raised here feels worth it now that it is our home. Glad to see you back, love!"';
  }
}

export function getPlayerChildDialogue(
  _childName: string,
  lifeStage: VillagerLifeStage,
  mentorshipFocus: ChildMentorshipFocus | null | undefined,
  spouseName: string | null,
  season: Season,
): string {
  const otherParent = spouseName ?? 'our family';
  if (lifeStage === 'baby') {
    return `"*giggle* *coos happily reaching up toward you and ${otherParent}*"`;
  }
  const focusLabel =
    CHILD_MENTORSHIP_OPTIONS.find((o) => o.id === mentorshipFocus)?.label ?? 'helper';
  if (lifeStage === 'child') {
    if (season === 'winter') {
      return `"Look at my breath in the cold air! ${otherParent} says I'm going to be a great ${focusLabel} like you someday!"`;
    }
    return `"I practiced being a ${focusLabel} today! Tell me a story about the caves and the big cities!"`;
  }
  if (lifeStage === 'teenager') {
    return `"I've been working hard on my ${focusLabel} lessons with the village folk. Soon I'll be ready to take on full duties beside you!"`;
  }
  return `"Growing up in this village taught me everything. Proud to stand beside you and ${otherParent} as a full adult!"`;
}
