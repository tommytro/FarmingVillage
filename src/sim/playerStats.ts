import { HEARTH_BLESSING_BONUS_ATK, HEARTH_BLESSING_XP_MULT } from './family';
import type { ItemStack, PlayerInventory } from './inventory';
import { getItemDef, isArmorItem, type ItemId } from './items';
import {
  canUnlockSkill,
  computePlayerSkillBonuses,
  getSkillDef,
  isSkillId,
  type PlayerSkillBonuses,
  type SkillId,
} from './skills';

/**
 * Pure TypeScript Player Vitality (HP), Invulnerability Frames & Defeat Resource-Drop Logic (`src/sim/`).
 * Zero PixiJS / DOM dependencies — multiplayer & headless server ready!
 */

export const DEFAULT_PLAYER_MAX_HP = 100;
export const HIT_INVULN_DURATION_SEC = 0.55;

export type PlayerStatsListener = () => void;

export interface DroppedPackRecord {
  readonly id: string;
  readonly tx: number;
  readonly ty: number;
  readonly items: ItemStack[];
}

export class PlayerStats {
  hp = DEFAULT_PLAYER_MAX_HP;
  maxHp = DEFAULT_PLAYER_MAX_HP;
  level = 1;
  xp = 0;
  skillPoints = 0;
  bonusAttackPower = 0;
  skillRanks: Partial<Record<SkillId, number>> = {};
  equippedArmor: ItemId | null = null;
  coins = 50;
  hearthBlessingActive = false;
  invulnTimer = 0;

  private readonly listeners = new Set<PlayerStatsListener>();

  subscribe(listener: PlayerStatsListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private emit(): void {
    for (const l of this.listeners) l();
  }

  get isDead(): boolean {
    return this.hp <= 0;
  }

  get isFullHp(): boolean {
    return this.hp >= this.maxHp;
  }

  /** XP required to advance from current level to next level */
  get xpToNextLevel(): number {
    return Math.round(50 + (this.level - 1) * 35 + Math.pow(this.level - 1, 1.5) * 15);
  }

  getSkillRank(id: SkillId): number {
    return Math.max(0, Math.floor(this.skillRanks[id] ?? 0));
  }

  getSkillBonuses(): PlayerSkillBonuses {
    return computePlayerSkillBonuses(this.skillRanks);
  }

  getSpentSkillPoints(): number {
    let total = 0;
    for (const v of Object.values(this.skillRanks)) {
      if (typeof v === 'number' && v > 0) total += Math.floor(v);
    }
    return total;
  }

  serializeSkillRanks(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(this.skillRanks)) {
      if (typeof v === 'number' && v > 0) out[k] = Math.floor(v);
    }
    return out;
  }

  addCoins(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.coins = Math.max(0, Math.floor(this.coins + amount));
    this.emit();
  }

  spendCoins(amount: number): boolean {
    const clean = Math.max(0, Math.floor(amount));
    if (clean <= 0) return true;
    if (this.coins < clean) return false;
    this.coins -= clean;
    this.emit();
    return true;
  }

  getArmorStats(): { bonusMaxHp: number; defense: number } {
    if (!this.equippedArmor || !isArmorItem(this.equippedArmor)) {
      return { bonusMaxHp: 0, defense: 0 };
    }
    const def = getItemDef(this.equippedArmor);
    return {
      bonusMaxHp: def.bonusMaxHp ?? 0,
      defense: Math.max(0, Math.min(75, def.defense ?? 0)),
    };
  }

  getTotalDefensePct(): number {
    return Math.min(75, this.getArmorStats().defense + this.getSkillBonuses().damageReductionPct);
  }

  getComputedMaxHp(): number {
    return (
      DEFAULT_PLAYER_MAX_HP +
      (this.level - 1) * 15 +
      this.getSkillBonuses().bonusMaxHp +
      this.getArmorStats().bonusMaxHp
    );
  }

  equipArmor(itemId: ItemId | null): { ok: boolean; previousArmor: ItemId | null; reason?: string } {
    if (itemId !== null && !isArmorItem(itemId)) {
      return { ok: false, previousArmor: null, reason: 'That item is not armor.' };
    }
    const previousArmor = this.equippedArmor;
    if (previousArmor === itemId) return { ok: true, previousArmor: null };

    const oldMax = this.maxHp;
    const ratio = oldMax > 0 ? Math.max(0, Math.min(1, this.hp / oldMax)) : 1;
    this.equippedArmor = itemId;
    const nextMax = this.getComputedMaxHp();
    this.maxHp = nextMax;
    this.hp = Math.max(1, Math.min(nextMax, Math.round(ratio * nextMax)));
    this.emit();
    return { ok: true, previousArmor };
  }

  unlockSkill(id: SkillId): { ok: boolean; reason?: string; newRank?: number } {
    const check = canUnlockSkill(id, this.skillRanks, this.skillPoints);
    if (!check.ok) return { ok: false, reason: check.reason };
    const oldMax = this.maxHp;
    const nextRank = this.getSkillRank(id) + 1;
    this.skillRanks[id] = nextRank;
    this.skillPoints -= 1;
    this.maxHp = this.getComputedMaxHp();
    const hpDelta = Math.max(0, this.maxHp - oldMax);
    this.hp = Math.min(this.maxHp, this.hp + hpDelta);
    this.emit();
    return { ok: true, newRank: nextRank };
  }

  respecSkills(): number {
    const refunded = this.getSpentSkillPoints();
    if (refunded <= 0) return 0;
    this.skillRanks = {};
    this.skillPoints += refunded;
    this.maxHp = this.getComputedMaxHp();
    this.hp = Math.max(1, Math.min(this.maxHp, this.hp));
    this.emit();
    return refunded;
  }

  setHearthBlessingActive(active: boolean): void {
    if (this.hearthBlessingActive === active) return;
    this.hearthBlessingActive = active;
    this.emit();
  }

  /** Effective melee damage combining equipped weapon power + level progression + Blade Mastery skill + Hearthside Blessing */
  getMeleeDamage(weaponAttackPower: number): number {
    return Math.max(
      1,
      weaponAttackPower +
        this.bonusAttackPower +
        this.getSkillBonuses().bonusMeleeAttack +
        (this.hearthBlessingActive ? HEARTH_BLESSING_BONUS_ATK : 0),
    );
  }

  /** Awards combat/adventuring XP (scaled by Camp Vitality & Hearthside Blessing), leveling up Max HP, Attack Power & Skill Points! */
  addXp(amount: number): { leveledUp: boolean; newLevel: number; levelsGained: number } {
    if (amount <= 0) return { leveledUp: false, newLevel: this.level, levelsGained: 0 };
    const mult = this.getSkillBonuses().xpGainMult * (this.hearthBlessingActive ? HEARTH_BLESSING_XP_MULT : 1);
    this.xp += Math.round(amount * mult);
    let levelsGained = 0;
    while (this.xp >= this.xpToNextLevel) {
      this.xp -= this.xpToNextLevel;
      this.level++;
      this.maxHp = this.getComputedMaxHp();
      this.hp = this.maxHp;
      this.bonusAttackPower += 2;
      this.skillPoints += 1;
      levelsGained++;
    }
    this.emit();
    return { leveledUp: levelsGained > 0, newLevel: this.level, levelsGained };
  }

  update(dt: number): void {
    if (this.invulnTimer > 0) {
      this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    }
  }

  /** Applies damage (respecting post-hit i-frames, equipped Armor Defense & Iron Skin skill DR). */
  takeDamage(amount: number, bypassInvuln = false): { applied: number; died: boolean } {
    if (amount <= 0 || this.hp <= 0) return { applied: 0, died: false };
    if (!bypassInvuln && this.invulnTimer > 0) return { applied: 0, died: false };

    const dr = this.getTotalDefensePct();
    const dmg = Math.max(1, Math.round(amount * (1 - dr / 100)));
    const prev = this.hp;
    this.hp = Math.max(0, this.hp - dmg);
    this.invulnTimer = HIT_INVULN_DURATION_SEC;
    const applied = prev - this.hp;
    this.emit();
    return { applied, died: this.hp <= 0 };
  }

  /** Heals up to `amount` HP; returns exact HP restored (`0` if already at max HP). */
  heal(amount: number): number {
    if (amount <= 0 || this.hp <= 0 || this.hp >= this.maxHp) return 0;
    const prev = this.hp;
    this.hp = Math.min(this.maxHp, this.hp + Math.round(amount));
    const restored = this.hp - prev;
    if (restored > 0) this.emit();
    return restored;
  }

  /** Restores player cleanly to 100% HP (e.g. resting at Bed / Sleeping Bag). */
  fullHeal(): number {
    return this.heal(this.maxHp - this.hp);
  }

  /** Revives a fainted hero back at camp/home with restored HP and brief grace i-frames. */
  revive(fraction = 1.0): void {
    this.hp = Math.max(1, Math.round(this.maxHp * Math.max(0.1, Math.min(1, fraction))));
    this.invulnTimer = 1.2;
    this.emit();
  }

  reset(): void {
    this.maxHp = DEFAULT_PLAYER_MAX_HP;
    this.hp = DEFAULT_PLAYER_MAX_HP;
    this.level = 1;
    this.xp = 0;
    this.skillPoints = 0;
    this.bonusAttackPower = 0;
    this.skillRanks = {};
    this.equippedArmor = null;
    this.hearthBlessingActive = false;
    this.invulnTimer = 0;
    this.emit();
  }

  restore(
    hp?: number,
    maxHp?: number,
    level?: number,
    xp?: number,
    skillPoints?: number,
    bonusAttackPower?: number,
    skillRanks?: Record<string, number>,
    equippedArmor?: ItemId | null,
    coins?: number,
  ): void {
    const cleanLevel = typeof level === 'number' && Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
    const cleanRanks: Partial<Record<SkillId, number>> = {};
    if (skillRanks && typeof skillRanks === 'object') {
      for (const [k, rawVal] of Object.entries(skillRanks)) {
        if (!isSkillId(k) || typeof rawVal !== 'number' || !Number.isFinite(rawVal)) continue;
        const maxR = getSkillDef(k).maxRank;
        const clamped = Math.max(0, Math.min(maxR, Math.floor(rawVal)));
        if (clamped > 0) cleanRanks[k] = clamped;
      }
    }
    this.skillRanks = cleanRanks;
    this.equippedArmor = equippedArmor && isArmorItem(equippedArmor) ? equippedArmor : null;
    this.level = cleanLevel;
    const defaultMaxForLevel = this.getComputedMaxHp();
    const cleanMax =
      typeof maxHp === 'number' && Number.isFinite(maxHp)
        ? Math.max(defaultMaxForLevel, Math.round(maxHp))
        : defaultMaxForLevel;
    const cleanHp =
      typeof hp === 'number' && Number.isFinite(hp) ? Math.max(1, Math.min(cleanMax, Math.round(hp))) : cleanMax;
    this.level = cleanLevel;
    this.xp = typeof xp === 'number' && Number.isFinite(xp) ? Math.max(0, Math.floor(xp)) : 0;
    this.skillPoints =
      typeof skillPoints === 'number' && Number.isFinite(skillPoints) ? Math.max(0, Math.floor(skillPoints)) : 0;
    this.bonusAttackPower =
      typeof bonusAttackPower === 'number' && Number.isFinite(bonusAttackPower)
        ? Math.max(0, Math.floor(bonusAttackPower))
        : (cleanLevel - 1) * 2;
    this.maxHp = cleanMax;
    this.hp = cleanHp;
    this.coins = typeof coins === 'number' && Number.isFinite(coins) ? Math.max(0, Math.floor(coins)) : 50;
    this.invulnTimer = 0;
    this.emit();
  }
}

/**
 * Extracts all gathered resources, seeds, consumables, and unplaced items on player defeat
 * while keeping ALL equipped tools, weapons, and upgrades safely in the player's inventory!
 */
export function extractDroppableResourcesOnDefeat(inventory: PlayerInventory): ItemStack[] {
  const dropped: ItemStack[] = [];
  for (let i = 0; i < inventory.unlockedSlotCount; i++) {
    const stack = inventory.slots[i];
    if (!stack || stack.count <= 0) continue;
    const def = getItemDef(stack.itemId);
    // Tools, weapons, and permanent upgrades are ALWAYS kept safely on defeat!
    if (def.category === 'tool' || def.category === 'weapon' || def.category === 'armor' || def.category === 'upgrade') {
      continue;
    }
    const existing = dropped.find((d) => d.itemId === stack.itemId);
    if (existing) {
      existing.count += stack.count;
    } else {
      dropped.push({ itemId: stack.itemId, count: stack.count });
    }
    inventory.removeFromSlot(i, stack.count);
  }
  return dropped;
}
