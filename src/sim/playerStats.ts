import type { ItemStack, PlayerInventory } from './inventory';
import { getItemDef } from './items';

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

  /** Effective melee damage combining equipped weapon power + level progression bonus */
  getMeleeDamage(weaponAttackPower: number): number {
    return Math.max(1, weaponAttackPower + this.bonusAttackPower);
  }

  /** Awards combat/adventuring XP, automatically leveling up Max HP, Attack Power & Skill Points! */
  addXp(amount: number): { leveledUp: boolean; newLevel: number; levelsGained: number } {
    if (amount <= 0) return { leveledUp: false, newLevel: this.level, levelsGained: 0 };
    this.xp += Math.round(amount);
    let levelsGained = 0;
    while (this.xp >= this.xpToNextLevel) {
      this.xp -= this.xpToNextLevel;
      this.level++;
      this.maxHp += 15;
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

  /** Applies damage (respecting brief post-hit i-frames unless `bypassInvuln` is true). */
  takeDamage(amount: number, bypassInvuln = false): { applied: number; died: boolean } {
    if (amount <= 0 || this.hp <= 0) return { applied: 0, died: false };
    if (!bypassInvuln && this.invulnTimer > 0) return { applied: 0, died: false };

    const dmg = Math.max(1, Math.round(amount));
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
  ): void {
    const cleanLevel = typeof level === 'number' && Number.isFinite(level) ? Math.max(1, Math.floor(level)) : 1;
    const defaultMaxForLevel = DEFAULT_PLAYER_MAX_HP + (cleanLevel - 1) * 15;
    const cleanMax =
      typeof maxHp === 'number' && Number.isFinite(maxHp) ? Math.max(10, Math.round(maxHp)) : defaultMaxForLevel;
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
