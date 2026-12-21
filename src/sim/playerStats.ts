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
    this.invulnTimer = 0;
    this.emit();
  }

  restore(hp?: number, maxHp?: number): void {
    const cleanMax =
      typeof maxHp === 'number' && Number.isFinite(maxHp) ? Math.max(10, Math.round(maxHp)) : DEFAULT_PLAYER_MAX_HP;
    const cleanHp =
      typeof hp === 'number' && Number.isFinite(hp) ? Math.max(1, Math.min(cleanMax, Math.round(hp))) : cleanMax;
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
    if (def.category === 'tool' || def.category === 'weapon' || def.category === 'upgrade') {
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
