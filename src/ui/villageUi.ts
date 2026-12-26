import type { Season } from '../engine/palette';
import { isDefenseBuilding, type BuildingManager } from '../sim/buildings';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef } from '../sim/items';
import type { RaidManager } from '../sim/raids';
import {
  getFriendshipHearts,
  getRoleLevel,
  TOWN_TASK_LIST,
  VILLAGER_TRAITS,
  type TaskPriority,
  type TownTaskCategory,
  type VillagerManager,
  type VillagerRecord,
} from '../sim/villagers';

export interface VillageUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  getSeasonWeather: () => { season: Season; weather: string };
  onRecruitVillager: (villagerId: string) => void;
  onDeclineVisitor: (villagerId: string) => void;
  onGiftSelectedItem: (villagerId: string) => { ok: boolean; reaction: string };
  onToast: (msg: string) => void;
}

/**
 * Charmingly styled Clear-Sky Highland 40 UI for:
 *  1. **Town Task Board & Village Roster Modal** (opened via `E` at physical Town Task Board OR `V` hotkey / HUD button)
 *  2. **Villager Talk & Gift Modal** (opened via `E` beside any Resident or Visiting Traveler)
 */
export class VillageUi {
  private readonly villagers: VillagerManager;
  private readonly buildings: BuildingManager;
  private readonly inventory: PlayerInventory;
  private readonly raids: RaidManager | undefined;
  private readonly callbacks: VillageUiCallbacks;

  private readonly boardModal: HTMLDivElement;
  private readonly boardMetaEl: HTMLDivElement;
  private readonly taskListEl: HTMLDivElement;
  private readonly rosterListEl: HTMLDivElement;

  private readonly talkModal: HTMLDivElement;
  private readonly talkBodyEl: HTMLDivElement;

  private boardOpen = false;
  private talkingVillagerId: string | null = null;
  private lastDialogueOverride: string | null = null;

  constructor(
    root: HTMLElement,
    villagers: VillagerManager,
    buildings: BuildingManager,
    inventory: PlayerInventory,
    callbacks: VillageUiCallbacks,
    raids?: RaidManager,
  ) {
    this.villagers = villagers;
    this.buildings = buildings;
    this.inventory = inventory;
    this.raids = raids;
    this.callbacks = callbacks;

    // 1. Town Task Board & Village Roster Modal
    this.boardModal = document.createElement('div');
    this.boardModal.className = 'village-modal-backdrop';
    this.boardModal.style.display = 'none';
    this.boardModal.innerHTML = `
      <div class="village-modal-card">
        <div class="village-modal-header">
          <div>
            <div class="village-modal-title">TOWN TASK BOARD &amp; VILLAGE ROSTER</div>
            <div class="village-modal-meta" id="village-board-meta"></div>
          </div>
          <button type="button" class="pixel-btn" id="village-board-close">Close [V / Esc]</button>
        </div>
        <div class="village-modal-body">
          <div class="village-tasks-col">
            <div class="village-section-head">TOWN WORK PRIORITIES</div>
            <div class="village-section-sub">Villagers automatically claim High priority jobs first, then Normal. Set Off to pause a role.</div>
            <div class="village-task-list" id="village-task-list"></div>
          </div>
          <div class="village-roster-col">
            <div class="village-section-head">VILLAGE ROSTER</div>
            <div class="village-roster-list" id="village-roster-list"></div>
          </div>
        </div>
      </div>
    `;
    root.appendChild(this.boardModal);

    this.boardMetaEl = this.boardModal.querySelector('#village-board-meta') as HTMLDivElement;
    this.taskListEl = this.boardModal.querySelector('#village-task-list') as HTMLDivElement;
    this.rosterListEl = this.boardModal.querySelector('#village-roster-list') as HTMLDivElement;

    this.boardModal.addEventListener('click', (e) => {
      if (e.target === this.boardModal) this.close();
    });
    (this.boardModal.querySelector('#village-board-close') as HTMLButtonElement).addEventListener('click', () =>
      this.close(),
    );

    // 2. Villager Talk & Gift Interaction Modal
    this.talkModal = document.createElement('div');
    this.talkModal.className = 'village-modal-backdrop';
    this.talkModal.style.display = 'none';
    this.talkModal.innerHTML = `<div class="villager-talk-card" id="villager-talk-body"></div>`;
    root.appendChild(this.talkModal);
    this.talkBodyEl = this.talkModal.querySelector('#villager-talk-body') as HTMLDivElement;

    this.talkModal.addEventListener('click', (e) => {
      if (e.target === this.talkModal) this.close();
    });

    this.villagers.subscribe(() => {
      if (this.boardOpen) this.renderBoard();
      if (this.talkingVillagerId) this.renderTalk();
    });
    this.buildings.subscribe(() => {
      if (this.boardOpen) this.renderBoard();
      if (this.talkingVillagerId) this.renderTalk();
    });
  }

  get isOpen(): boolean {
    return this.boardOpen || this.talkingVillagerId !== null;
  }

  get isBoardOpen(): boolean {
    return this.boardOpen;
  }

  openBoard(): void {
    this.talkingVillagerId = null;
    this.lastDialogueOverride = null;
    this.talkModal.style.display = 'none';
    this.boardOpen = true;
    this.boardModal.style.display = 'flex';
    this.renderBoard();
    this.callbacks.onToggleOpen(true);
  }

  toggleBoard(): void {
    if (this.boardOpen) this.close();
    else this.openBoard();
  }

  openTalk(villagerId: string): void {
    const v = this.villagers.getById(villagerId);
    if (!v) return;
    this.boardOpen = false;
    this.boardModal.style.display = 'none';
    this.talkingVillagerId = villagerId;
    this.lastDialogueOverride = null;
    this.talkModal.style.display = 'flex';
    this.renderTalk();
    this.callbacks.onToggleOpen(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.boardOpen = false;
    this.talkingVillagerId = null;
    this.lastDialogueOverride = null;
    this.boardModal.style.display = 'none';
    this.talkModal.style.display = 'none';
    this.callbacks.onToggleOpen(false);
  }

  private renderHearts(friendship: number): string {
    const filled = getFriendshipHearts(friendship);
    let html = '<span class="villager-hearts" title="Friendship Hearts">';
    for (let i = 0; i < 5; i++) {
      html += `<span class="${i < filled ? 'heart-on' : 'heart-off'}">♥</span>`;
    }
    html += '</span>';
    return html;
  }

  private portraitUrl(v: VillagerRecord): string {
    return v.gender === 'female' ? '/assets/sprites/villager_female_se.png' : '/assets/sprites/villager_male_se.png';
  }

  private renderBoard(): void {
    const residents = this.villagers.getResidents();
    const visitors = this.villagers.getVisitors();
    const captives = this.villagers.getCaptives();
    const beds = this.villagers.getHousingBeds(this.buildings);

    const wallCount = this.buildings.getAll().filter((b) => isDefenseBuilding(b.defId) && b.tier >= 1).length;
    const raidsNote = this.raids ? ` · Walls: ${wallCount} · Raids Repelled: ${this.raids.raidsDefended}` : '';
    this.boardMetaEl.textContent = `Residents: ${residents.length} · Housing Beds: ${beds} (${Math.floor(beds / 2)} Small House${beds === 2 ? '' : 's'})${raidsNote}${visitors.length > 0 ? ` · ${visitors.length} Visitor Waiting!` : ''}`;

    // Render Task Board Priority Rows
    this.taskListEl.innerHTML = '';
    const claimedSeams = this.villagers.getClaimedCaveSeams();
    for (const task of TOWN_TASK_LIST) {
      const curPrio = this.villagers.taskPriorities[task.id];
      const extraDesc =
        task.id === 'mine'
          ? claimedSeams.length > 0
            ? ` (Claimed: ${claimedSeams.length} seam${claimedSeams.length === 1 ? '' : 's'} — ${claimedSeams.map((s) => s.oreLabel).join(', ')})`
            : ' (Claim a Permanent Ore Seam inside a cave with E first!)'
          : '';
      const row = document.createElement('div');
      row.className = 'village-task-row';
      row.innerHTML = `
        <div class="village-task-info">
          <div class="village-task-name">${task.name}</div>
          <div class="village-task-desc">${task.description}${extraDesc}</div>
        </div>
        <div class="village-prio-group" data-cat="${task.id}">
          ${(['high', 'normal', 'off'] as TaskPriority[])
            .map(
              (p) =>
                `<button type="button" class="village-prio-btn prio-${p}${curPrio === p ? ' active' : ''}" data-prio="${p}">${p.toUpperCase()}</button>`,
            )
            .join('')}
        </div>
      `;
      row.querySelectorAll<HTMLButtonElement>('.village-prio-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
          const prio = btn.dataset.prio as TaskPriority;
          this.villagers.setTaskPriority(task.id as TownTaskCategory, prio);
          this.callbacks.onToast(`Town Task "${task.name}" set to ${prio.toUpperCase()}.`);
        });
      });
      this.taskListEl.appendChild(row);
    }

    // Render Roster Cards
    this.rosterListEl.innerHTML = '';
    const visible = [...visitors, ...residents];
    if (visible.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'village-empty-note';
      empty.innerHTML = `
        <strong>No villagers have settled yet!</strong><br/>
        • Build a <strong>Small House</strong> (<code>B</code> Build Menu) to add 2 beds &amp; attract wandering travelers.<br/>
        ${captives.length > 0 ? '• Or venture to the <strong>NE Bandit Scout Camp</strong> to rescue a captive traveler with a unique trait!' : ''}
      `;
      this.rosterListEl.appendChild(empty);
    } else {
      for (const v of visible) {
        const trait = VILLAGER_TRAITS[v.trait];
        const bLvl = getRoleLevel(v.roleSkills.build);
        const fLvl = getRoleLevel(v.roleSkills.farm);
        const gLvl = getRoleLevel(v.roleSkills.gather);
        const mLvl = getRoleLevel(v.roleSkills.mine);
        const grdLvl = getRoleLevel(v.roleSkills.guard);
        const card = document.createElement('div');
        card.className = `village-roster-card${v.status === 'visiting' ? ' is-visitor' : ''}`;
        card.innerHTML = `
          <div class="village-roster-top">
            <img class="village-portrait-sm" src="${this.portraitUrl(v)}" alt="${v.name}" />
            <div class="village-roster-main">
              <div class="village-roster-name-row">
                <strong>${v.name}</strong>
                <span class="inv-cat-tag">${v.lifeStage.toUpperCase()} · ${v.gender === 'female' ? 'F' : 'M'}</span>
                <span class="village-trait-pill">${trait.name}</span>
              </div>
              <div class="village-roster-sub">
                ${this.renderHearts(v.friendship)}
                <span>HP ${Math.round(v.hp)}/${v.maxHp}</span>
                <span>· ${v.taskLabel}</span>
              </div>
              <div class="village-skills-mini">
                <span>Build: ${bLvl.rankName}</span>
                <span>Farm: ${fLvl.rankName}</span>
                <span>Gather: ${gLvl.rankName}</span>
                <span>Mine: ${mLvl.rankName}</span>
                <span>Guard: ${grdLvl.rankName}</span>
              </div>
            </div>
            <button type="button" class="pixel-btn village-inspect-btn">${v.status === 'visiting' ? 'Greet' : 'Talk'}</button>
          </div>
        `;
        (card.querySelector('.village-inspect-btn') as HTMLButtonElement).addEventListener('click', () => {
          this.openTalk(v.id);
        });
        this.rosterListEl.appendChild(card);
      }

      if (captives.length > 0) {
        const hint = document.createElement('div');
        hint.className = 'village-captive-hint';
        hint.textContent = `Rumor: A captive traveler is still held at the NE Bandit Scout Camp — rescue them to gain a unique-trait ally!`;
        this.rosterListEl.appendChild(hint);
      }
      if (beds <= residents.length) {
        const houseHint = document.createElement('div');
        houseHint.className = 'village-captive-hint';
        houseHint.textContent = `Build another Small House (2 beds each) to attract more wandering Highland travelers.`;
        this.rosterListEl.appendChild(houseHint);
      }
      if (this.raids && this.raids.fallenVillagers.length > 0) {
        const mem = document.createElement('div');
        mem.className = 'village-memorial-note';
        const names = this.raids.fallenVillagers.map((f) => `${f.name} (Wave ${f.waveNumber})`).join(', ');
        mem.textContent = `Fallen Defenders: ${names}`;
        this.rosterListEl.appendChild(mem);
      }
    }
  }

  private renderTalk(): void {
    const v = this.talkingVillagerId ? this.villagers.getById(this.talkingVillagerId) : undefined;
    if (!v) {
      this.close();
      return;
    }
    const trait = VILLAGER_TRAITS[v.trait];
    const { season, weather } = this.callbacks.getSeasonWeather();
    const dialogue = this.lastDialogueOverride ?? this.villagers.getDialogue(v, season, weather);
    const sel = this.inventory.getSelectedEntry();
    const canGift = sel && sel.def.category !== 'tool' && sel.def.category !== 'weapon';
    const beds = this.villagers.getHousingBeds(this.buildings);
    const housedCount = this.villagers.getResidents().filter((r) => r.homeBuildingId !== null).length;
    const hasOpenBed = beds > housedCount;

    const skills: Array<[string, number]> = [
      ['Builder', v.roleSkills.build],
      ['Farmer', v.roleSkills.farm],
      ['Forester', v.roleSkills.gather],
      ['Guard', v.roleSkills.guard],
      ['Healer', v.roleSkills.healer],
    ];

    this.talkBodyEl.innerHTML = `
      <div class="village-modal-header">
        <div>
          <div class="village-modal-title">${v.name.toUpperCase()}</div>
          <div class="village-modal-meta">${v.lifeStage.charAt(0).toUpperCase() + v.lifeStage.slice(1)} · ${v.gender === 'female' ? 'Female' : 'Male'} · ${v.status === 'visiting' ? 'Wandering Traveler' : 'Village Resident'}</div>
        </div>
        <button type="button" class="pixel-btn" id="villager-talk-close">Close [Esc]</button>
      </div>
      <div class="villager-talk-profile">
        <div class="villager-portrait-box">
          <img class="village-portrait-lg" src="${this.portraitUrl(v)}" alt="${v.name}" />
        </div>
        <div class="villager-talk-stats">
          <div class="village-roster-name-row">
            <span class="village-trait-pill">${trait.name}</span>
            ${this.renderHearts(v.friendship)}
            <span class="villager-hp-pill">HP ${Math.round(v.hp)} / ${v.maxHp}</span>
          </div>
          <div class="village-task-desc">${trait.description}</div>
          <div class="villager-current-job">Current Activity: <strong>${v.taskLabel}</strong></div>
          <div class="villager-skill-grid">
            ${skills
              .map(([label, xp]) => {
                const info = getRoleLevel(xp);
                return `<div class="villager-skill-chip"><span>${label}</span><strong>${info.rankName}</strong></div>`;
              })
              .join('')}
          </div>
        </div>
      </div>
      <div class="villager-dialogue-box">${dialogue}</div>
      <div class="villager-talk-actions">
        ${
          v.status === 'visiting'
            ? `
          <button type="button" class="pixel-btn village-primary-btn" id="villager-recruit-btn" ${hasOpenBed ? '' : 'disabled'}>
            ${hasOpenBed ? 'Welcome to Village (+1 Resident)' : 'Need Open Small House Bed'}
          </button>
          <button type="button" class="pixel-btn" id="villager-decline-btn">Decline Politely</button>
        `
            : ''
        }
        <button type="button" class="pixel-btn${canGift ? ' village-gift-btn' : ''}" id="villager-gift-btn" ${canGift ? '' : 'disabled'}>
          ${canGift ? `Gift ${getItemDef(sel.stack.itemId).name} (1)` : 'Select Food / Item on Quickbar to Gift'}
        </button>
        <button type="button" class="pixel-btn" id="villager-open-board-btn">Task Board [V]</button>
      </div>
    `;

    (this.talkBodyEl.querySelector('#villager-talk-close') as HTMLButtonElement).addEventListener('click', () =>
      this.close(),
    );
    (this.talkBodyEl.querySelector('#villager-open-board-btn') as HTMLButtonElement).addEventListener('click', () =>
      this.openBoard(),
    );
    (this.talkBodyEl.querySelector('#villager-gift-btn') as HTMLButtonElement).addEventListener('click', () => {
      const res = this.callbacks.onGiftSelectedItem(v.id);
      if (res.ok) {
        this.lastDialogueOverride = res.reaction;
        this.renderTalk();
      }
    });

    const recruitBtn = this.talkBodyEl.querySelector('#villager-recruit-btn') as HTMLButtonElement | null;
    if (recruitBtn) {
      recruitBtn.addEventListener('click', () => {
        this.callbacks.onRecruitVillager(v.id);
        this.lastDialogueOverride = `"Thank you! I'll unpack my gear and check the Town Task Board right away!"`;
        this.renderTalk();
      });
    }
    const declineBtn = this.talkBodyEl.querySelector('#villager-decline-btn') as HTMLButtonElement | null;
    if (declineBtn) {
      declineBtn.addEventListener('click', () => {
        this.callbacks.onDeclineVisitor(v.id);
        this.close();
      });
    }
  }
}
