import type { FestivalManager } from '../sim/festivals';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef, type ItemId } from '../sim/items';
import type { StorageManager } from '../sim/storage';

export interface FestivalUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  getPlayerCoins: () => number;
  isInTown: () => boolean;
  onBuyItem: (itemId: ItemId) => void;
  onCompleteBounty: (bountyId: string) => void;
  onCelebrate: () => void;
}

function formatTimer(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}

/**
 * Charming Clear-Sky Highland 40 Seasonal Festival & Traveling Fair Modal.
 * Features festival goods purchase (Coins), peaceful seasonal bounties (Pack + Town Chests),
 * and a once-per-season Celebrate Together action (Coins/XP/friendship/delicacy — zero stat debuffs!).
 */
export class FestivalUi {
  isOpen = false;
  private readonly backdrop: HTMLDivElement;
  private readonly titleEl: HTMLElement;
  private readonly subEl: HTMLElement;
  private readonly greetingEl: HTMLElement;
  private readonly coinsEl: HTMLElement;
  private readonly celebrateBtn: HTMLButtonElement;
  private readonly stockListEl: HTMLDivElement;
  private readonly bountyListEl: HTMLDivElement;

  private readonly festivals: FestivalManager;
  private readonly inventory: PlayerInventory;
  private readonly storage: StorageManager;
  private readonly callbacks: FestivalUiCallbacks;

  constructor(
    host: HTMLElement,
    festivals: FestivalManager,
    inventory: PlayerInventory,
    storage: StorageManager,
    callbacks: FestivalUiCallbacks,
  ) {
    this.festivals = festivals;
    this.inventory = inventory;
    this.storage = storage;
    this.callbacks = callbacks;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'inv-modal-backdrop hidden';

    const card = document.createElement('div');
    card.className = 'pixel-panel festival-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    this.titleEl = document.createElement('div');
    this.titleEl.className = 'inv-modal-title';
    this.subEl = document.createElement('div');
    this.subEl.className = 'inv-modal-sub';
    titleWrap.append(this.titleEl, this.subEl);

    const headerRight = document.createElement('div');
    headerRight.className = 'festival-header-right';
    this.coinsEl = document.createElement('span');
    this.coinsEl.className = 'hud-coins-badge';
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [Esc]';
    closeBtn.addEventListener('click', () => this.close());
    headerRight.append(this.coinsEl, closeBtn);
    header.append(titleWrap, headerRight);

    const greetRow = document.createElement('div');
    greetRow.className = 'festival-greet-row';
    this.greetingEl = document.createElement('div');
    this.greetingEl.className = 'festival-greeting';
    this.celebrateBtn = document.createElement('button');
    this.celebrateBtn.type = 'button';
    this.celebrateBtn.className = 'pixel-btn';
    this.celebrateBtn.addEventListener('click', () => {
      this.callbacks.onCelebrate();
      this.render();
    });
    greetRow.append(this.greetingEl, this.celebrateBtn);

    const body = document.createElement('div');
    body.className = 'festival-body-grid';

    const stockCol = document.createElement('div');
    stockCol.className = 'festival-section';
    const stockHeading = document.createElement('div');
    stockHeading.className = 'festival-section-title';
    stockHeading.textContent = 'Festival Market Goods';
    this.stockListEl = document.createElement('div');
    this.stockListEl.className = 'festival-list';
    stockCol.append(stockHeading, this.stockListEl);

    const bountyCol = document.createElement('div');
    bountyCol.className = 'festival-section';
    const bountyHeading = document.createElement('div');
    bountyHeading.className = 'festival-section-title';
    bountyHeading.textContent = 'Seasonal Bounties';
    this.bountyListEl = document.createElement('div');
    this.bountyListEl.className = 'festival-list';
    bountyCol.append(bountyHeading, this.bountyListEl);

    body.append(stockCol, bountyCol);
    card.append(header, greetRow, body);
    this.backdrop.appendChild(card);

    this.backdrop.addEventListener('click', (ev) => {
      if (ev.target === this.backdrop) this.close();
    });
    host.appendChild(this.backdrop);
  }

  open(): void {
    if (!this.festivals.isActive) return;
    this.isOpen = true;
    this.backdrop.classList.remove('hidden');
    this.render();
    this.callbacks.onToggleOpen(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.backdrop.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  render(): void {
    const def = this.festivals.getActiveDef();
    if (!def || !this.festivals.isActive) {
      this.close();
      return;
    }
    const coins = this.callbacks.getPlayerCoins();
    const inTown = this.callbacks.isInTown();
    this.titleEl.textContent = def.name;
    this.subEl.textContent = `Merchant ${def.merchantName} · ${def.season.charAt(0).toUpperCase() + def.season.slice(1)} · Time Left: ${formatTimer(this.festivals.timeRemainingSec)}`;
    this.greetingEl.textContent = `"${def.greeting}"`;
    this.coinsEl.textContent = `${coins}c`;

    const delName = getItemDef(def.delicacyItemId).name;
    this.celebrateBtn.disabled = this.festivals.celebrated;
    this.celebrateBtn.textContent = this.festivals.celebrated
      ? `Celebrated (${def.name})`
      : `Celebrate Together (+8♥ & ${delName})`;

    // Stock list
    this.stockListEl.innerHTML = '';
    for (const entry of def.stock) {
      const itemDef = getItemDef(entry.itemId);
      const left = this.festivals.stockRemaining[entry.itemId] ?? 0;
      const row = document.createElement('div');
      row.className = 'festival-item-row';

      const img = document.createElement('img');
      img.src = itemDef.iconPath;
      img.alt = itemDef.name;
      img.className = 'festival-item-icon';

      const meta = document.createElement('div');
      meta.className = 'festival-item-meta';
      meta.innerHTML = `<strong>${itemDef.name}</strong><span>${left > 0 ? `${left} left` : 'Sold out'} · ${entry.price}c</span>`;

      const buyBtn = document.createElement('button');
      buyBtn.type = 'button';
      buyBtn.className = 'pixel-btn';
      buyBtn.textContent = left > 0 ? `Buy ${entry.price}c` : 'Out';
      buyBtn.disabled = left <= 0 || coins < entry.price;
      buyBtn.addEventListener('click', () => {
        this.callbacks.onBuyItem(entry.itemId);
        this.render();
      });

      row.append(img, meta, buyBtn);
      this.stockListEl.appendChild(row);
    }

    // Bounty list
    this.bountyListEl.innerHTML = '';
    for (const b of def.bounties) {
      const done = this.festivals.completedBountyIds.has(b.id);
      const itemDef = getItemDef(b.itemId);
      const have = this.storage.getAvailableCount(b.itemId, this.inventory, inTown);
      const row = document.createElement('div');
      row.className = `festival-item-row${done ? ' is-done' : ''}`;

      const img = document.createElement('img');
      img.src = itemDef.iconPath;
      img.alt = itemDef.name;
      img.className = 'festival-item-icon';

      const bonusTxt = b.bonusItemId
        ? ` + ${b.bonusItemCount ?? 1}× ${getItemDef(b.bonusItemId).name}`
        : '';
      const meta = document.createElement('div');
      meta.className = 'festival-item-meta';
      meta.innerHTML = `<strong>${b.title}</strong><span>${b.count}× ${itemDef.name} (${have}/${b.count}) · +${b.coinReward}c +${b.xpReward} XP +${b.friendshipBonus}♥${bonusTxt}</span>`;

      const turnInBtn = document.createElement('button');
      turnInBtn.type = 'button';
      turnInBtn.className = 'pixel-btn';
      turnInBtn.textContent = done ? 'Done' : 'Deliver';
      turnInBtn.disabled = done || have < b.count;
      turnInBtn.addEventListener('click', () => {
        this.callbacks.onCompleteBounty(b.id);
        this.render();
      });

      row.append(img, meta, turnInBtn);
      this.bountyListEl.appendChild(row);
    }
  }
}
