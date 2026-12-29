import type { Season } from '../engine/palette';
import { getBuildingBedInfo, isDefenseBuilding, type BuildingManager } from '../sim/buildings';
import {
  CHILD_MENTORSHIP_OPTIONS,
  isPlayerSpouseId,
  PLAYER_MARRIAGE_MIN_FRIENDSHIP,
  type ChildMentorshipFocus,
} from '../sim/family';
import { AILMENT_DEFS, getHealerPerks } from '../sim/health';
import type { PlayerInventory } from '../sim/inventory';
import { getItemDef, type ItemId } from '../sim/items';
import type { RaidManager } from '../sim/raids';
import type { SettlementSnapshot } from '../sim/settlement';
import {
  AGE_ADULT_SEC,
  AGE_CHILD_SEC,
  AGE_TEEN_SEC,
  getFriendshipHearts,
  getRoleLevel,
  getScoutPerks,
  getTraderPerks,
  getVillagerCombatStats,
  TOWN_TASK_LIST,
  VILLAGER_DUTY_META,
  VILLAGER_TRAITS,
  type TaskPriority,
  type TownTaskCategory,
  type VillagerDuty,
  type VillagerManager,
  type VillagerRecord,
} from '../sim/villagers';

export interface VillageUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  getSeasonWeather: () => { season: Season; weather: string };
  onRecruitVillager: (villagerId: string) => void;
  onDeclineVisitor: (villagerId: string) => void;
  onGiftSelectedItem: (villagerId: string) => { ok: boolean; reaction: string };
  onSetVillagerDuty?: (villagerId: string, duty: VillagerDuty) => void;
  getAvailableEquipment?: (slot: 'weapon' | 'armor') => Array<{ itemId: ItemId; count: number }>;
  onEquipVillagerItem?: (villagerId: string, slot: 'weapon' | 'armor', itemId: ItemId | null) => void;
  getAvailableMedicines?: () => Array<{ itemId: ItemId; count: number }>;
  onTreatVillager?: (villagerId: string, itemId: ItemId) => void;
  onMarryVillager?: (villagerId: string, partnerId: string) => void;
  onHaveChild?: (villagerId: string) => void;
  getPromiseRingCount?: () => number;
  onProposeMarriage?: (villagerId: string) => void;
  onHavePlayerChild?: (customName?: string, gender?: 'male' | 'female' | 'random') => void;
  onToggleSpouseFollow?: () => void;
  onClaimSpouseCarePackage?: () => void;
  onSetChildMentorship?: (childId: string, focus: ChildMentorshipFocus) => void;
  onRenameChild?: (childId: string, newName: string) => void;
  getSettlementSnapshot?: () => SettlementSnapshot;
  getLivestockSummary?: () => { owned: number; sheltered: number; capacity: number; haulBonus: number };
  onOpenLivestock?: () => void;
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
  private readonly settlementBannerEl: HTMLDivElement;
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
        <div class="village-settlement-banner" id="village-settlement-banner"></div>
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
    this.settlementBannerEl = this.boardModal.querySelector('#village-settlement-banner') as HTMLDivElement;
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

    const shouldSkipModalRefresh = (modal: HTMLDivElement): boolean => {
      const ae = document.activeElement as HTMLElement | null;
      if (ae && modal.contains(ae) && (ae.tagName === 'INPUT' || ae.tagName === 'SELECT' || ae.tagName === 'TEXTAREA')) {
        return true;
      }
      return Boolean(modal.querySelector('button:active'));
    };

    this.villagers.subscribe(() => {
      if (this.boardOpen && !shouldSkipModalRefresh(this.boardModal)) this.renderBoard();
      if (this.talkingVillagerId && !shouldSkipModalRefresh(this.talkModal)) this.renderTalk();
    });
    this.buildings.subscribe(() => {
      if (this.boardOpen && !shouldSkipModalRefresh(this.boardModal)) this.renderBoard();
      if (this.talkingVillagerId && !shouldSkipModalRefresh(this.talkModal)) this.renderTalk();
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

  private getGrowthMeta(v: VillagerRecord): { pct: number; label: string } {
    if (v.lifeStage === 'baby') {
      const pct = Math.min(100, Math.round((v.ageSec / AGE_CHILD_SEC) * 100));
      return { pct, label: `Baby → Child (${pct}%)` };
    }
    if (v.lifeStage === 'child') {
      const pct = Math.min(100, Math.round(((v.ageSec - AGE_CHILD_SEC) / (AGE_TEEN_SEC - AGE_CHILD_SEC)) * 100));
      return { pct, label: `Child → Teen (${pct}%)` };
    }
    if (v.lifeStage === 'teenager') {
      const pct = Math.min(100, Math.round(((v.ageSec - AGE_TEEN_SEC) / (AGE_ADULT_SEC - AGE_TEEN_SEC)) * 100));
      return { pct, label: `Teen → Adult (${pct}%)` };
    }
    return { pct: 100, label: 'Adult' };
  }

  private escapeAttr(str: string): string {
    return str.replace(/[<>&"']/g, '');
  }

  private renderPlayerFamilyCard(): HTMLElement {
    const card = document.createElement('div');
    card.className = 'village-family-card';
    const spouse = this.villagers.getPlayerSpouse();
    const homeId = this.villagers.getPlayerHomeId(this.buildings);
    const homeInst = homeId ? this.buildings.get(homeId) : undefined;
    const homeInfo = homeInst ? getBuildingBedInfo(homeInst, this.buildings) : null;
    const homeName = homeInst ? this.buildings.getCurrentTierDef(homeInst).name : 'Unclaimed';
    const homeOcc = homeInst ? this.villagers.getHomeOccupantCount(homeInst.id) : 0;
    const kids = this.villagers.getPlayerChildren();
    const grandkids = this.villagers.getPlayerGrandchildren();
    const blessingSec = Math.ceil(this.villagers.playerFamily.hearthBlessingTimerSec);
    const giftCd = Math.ceil(this.villagers.playerFamily.spouseGiftCooldownSec);
    const childCd = Math.ceil(this.villagers.playerFamily.childCooldownSec);
    const canHaveKid = Boolean(spouse && homeInst && homeInfo && homeOcc < homeInfo.beds && childCd <= 0);
    const rings = this.callbacks.getPromiseRingCount?.() ?? 0;

    if (!spouse) {
      card.innerHTML = `
        <div class="village-family-card-head">
          <span>♥ YOUR FAMILY &amp; HOME</span>
          <span class="village-trait-pill">${homeInst ? homeName : 'No Home Claimed'}</span>
        </div>
        <div class="village-task-desc">
          Raise an unmarried adult resident to <strong>4+ Hearts</strong>, craft a <strong>Highland Promise Ring</strong> (Workbench / Forge: 1 Gold + 1 Silver Ingot · Owned: ${rings}), and claim or build a private <strong>Small House</strong> to propose via Talk (<code>E</code>).
        </div>
      `;
      return card;
    }

    const blessLabel =
      blessingSec > 0
        ? `🔥 Hearth Blessing (${Math.floor(blessingSec / 60)}:${String(blessingSec % 60).padStart(2, '0')})`
        : 'Warm by your home Hearth/Bed for Blessing (+2 ATK, +15% XP)';

    const kidsHtml = kids
      .map((k) => {
        const g = this.getGrowthMeta(k);
        const mentorBtns =
          k.lifeStage !== 'adult'
            ? `<div class="family-mentor-bar">
                ${CHILD_MENTORSHIP_OPTIONS.map(
                  (opt) =>
                    `<button type="button" class="family-mentor-btn${k.mentorshipFocus === opt.id ? ' active' : ''}" data-kid-id="${k.id}" data-focus="${opt.id}">${opt.shortLabel}</button>`,
                ).join('')}
              </div>`
            : '';
        return `
          <div class="family-child-row">
            <div class="family-child-top">
              <span><strong>${this.escapeAttr(k.name)}</strong> <span class="family-child-pill">${k.lifeStage.toUpperCase()} · ${k.gender === 'female' ? 'F' : 'M'}</span></span>
              <span class="village-task-desc">${g.label} · ${k.taskLabel}</span>
            </div>
            ${k.lifeStage !== 'adult' ? `<div class="family-growth-track"><div class="family-growth-fill" style="width:${g.pct}%"></div></div>` : ''}
            ${mentorBtns}
          </div>
        `;
      })
      .join('');

    card.innerHTML = `
      <div class="village-family-card-head">
        <span>♥ YOUR FAMILY · Married to ${this.escapeAttr(spouse.name)}</span>
        <span class="village-trait-pill">${homeName} (${homeOcc}/${homeInfo?.beds ?? 0} Beds)</span>
      </div>
      <div class="village-task-desc">${blessLabel}</div>
      <div class="family-actions-row">
        <button type="button" class="pixel-btn village-primary-btn" id="fam-toggle-follow">${this.villagers.playerFamily.spouseFollowing ? 'Return to Village Duty' : 'Follow Me (Companion)'}</button>
        <button type="button" class="pixel-btn" id="fam-care-pkg" ${giftCd > 0 ? 'disabled' : ''}>${giftCd > 0 ? `Care Pkg (${giftCd}s)` : 'Claim Care Package'}</button>
      </div>
      ${
        homeInst && homeInfo && homeOcc < homeInfo.beds
          ? `<div class="family-child-form">
              <input type="text" class="family-name-input" id="fam-child-name" name="childName" maxlength="18" placeholder="Child name (optional)" />
              <select class="family-gender-select" id="fam-child-gender" name="childGender">
                <option value="random">Random</option>
                <option value="female">Girl</option>
                <option value="male">Boy</option>
              </select>
              <button type="button" class="pixel-btn village-primary-btn" id="fam-have-child" ${canHaveKid ? '' : 'disabled'}>${childCd > 0 ? `Wait ${childCd}s` : 'Welcome Child'}</button>
            </div>`
          : `<div class="villager-equip-none">${homeInfo ? `Home full (${homeOcc}/${homeInfo.beds} Beds) — upgrade to Family Homestead (5 Beds) for more children.` : 'Claim a private Family Home to welcome children.'}</div>`
      }
      ${kids.length > 0 ? kidsHtml : `<div class="village-task-desc">No children yet. Open beds in your Family Home let you welcome children!</div>`}
      ${grandkids.length > 0 ? `<div class="village-task-desc"><strong>Grandchildren:</strong> ${grandkids.map((g) => this.escapeAttr(g.name)).join(', ')}</div>` : ''}
    `;

    (card.querySelector('#fam-toggle-follow') as HTMLButtonElement | null)?.addEventListener('click', () => {
      this.callbacks.onToggleSpouseFollow?.();
    });
    (card.querySelector('#fam-care-pkg') as HTMLButtonElement | null)?.addEventListener('click', () => {
      this.callbacks.onClaimSpouseCarePackage?.();
    });
    (card.querySelector('#fam-have-child') as HTMLButtonElement | null)?.addEventListener('click', () => {
      const nameInput = card.querySelector('#fam-child-name') as HTMLInputElement | null;
      const genderSel = card.querySelector('#fam-child-gender') as HTMLSelectElement | null;
      const rawName = nameInput?.value ?? '';
      const gender = (genderSel?.value as 'male' | 'female' | 'random' | undefined) ?? 'random';
      this.callbacks.onHavePlayerChild?.(rawName, gender);
    });
    card.querySelectorAll<HTMLButtonElement>('.family-mentor-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kidId = btn.dataset.kidId ?? '';
        const focus = btn.dataset.focus as ChildMentorshipFocus;
        if (kidId && focus) this.callbacks.onSetChildMentorship?.(kidId, focus);
      });
    });

    return card;
  }

  private renderBoard(): void {
    const residents = this.villagers.getResidents();
    const visitors = this.villagers.getVisitors();
    const captives = this.villagers.getCaptives();
    const settlement = this.callbacks.getSettlementSnapshot?.();
    const housing = this.villagers.getHousingSummary(this.buildings, settlement?.bonusBeds ?? 0);

    const wallCount = this.buildings.getAll().filter((b) => isDefenseBuilding(b.defId) && b.tier >= 1).length;
    const duties = this.villagers.getDutyCounts();
    const sickCount = this.villagers.getSickOrWoundedResidents().length;
    const herd = this.callbacks.getLivestockSummary?.();
    const raidsNote = this.raids ? ` · Defenses: ${wallCount} · Raids Repelled: ${this.raids.raidsDefended}` : '';
    const sickNote = sickCount > 0 ? ` · ⚠ ${sickCount} Sick!` : '';
    const dutyNote = ` · Scouts: ${duties.scouts} · Healers: ${duties.healers} · Ranchers: ${duties.ranchers} · Traders: ${duties.traders} · Fishers: ${duties.fishers} · Guards: ${duties.guards} · Soldiers: ${duties.soldiers}`;
    const herdNote = herd ? ` · Herd: ${herd.owned} (${herd.sheltered}/${herd.capacity} sheltered${herd.haulBonus > 0 ? `, +${herd.haulBonus} haul` : ''})` : '';
    const bedsDetail = `Beds: ${housing.totalBeds} (Homes ${housing.familyHomeBeds} · Dwellings ${housing.groupDwellingBeds} · Shops ${housing.shopQuartersBeds}${housing.bonusBeds > 0 ? ` · +${housing.bonusBeds}` : ''}) · Free Homes: ${housing.availableFamilyHomes}`;
    this.boardMetaEl.textContent = `Residents: ${residents.length} · ${bedsDetail}${dutyNote}${sickNote}${herdNote}${raidsNote}${visitors.length > 0 ? ` · ${visitors.length} Visitor Waiting!` : ''}`;

    if (settlement) {
      const next = settlement.nextTier;
      const chips = settlement.nextRequirements
        .map(
          (r) =>
            `<span class="settlement-req-chip${r.met ? ' met' : ''}">${r.met ? '✓ ' : ''}${r.label} ${r.current}/${r.target}</span>`,
        )
        .join('');
      const perksLine = settlement.tier.perks.join(' · ');
      this.settlementBannerEl.style.display = 'flex';
      this.settlementBannerEl.innerHTML = `
        <div class="settlement-banner-top">
          <span class="settlement-tier-badge">${settlement.tier.name.toUpperCase()}</span>
          <span class="settlement-perks-line">${perksLine}</span>
        </div>
        ${
          next
            ? `<div class="settlement-reqs-row"><span class="settlement-next-lbl">Next (${next.name}):</span>${chips}</div>`
            : `<div class="settlement-reqs-row"><span class="settlement-next-lbl">Maximum Settlement Tier Reached!</span></div>`
        }
      `;
    } else {
      this.settlementBannerEl.style.display = 'none';
    }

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

    // Render Player Family Card + Roster Cards
    this.rosterListEl.innerHTML = '';
    this.rosterListEl.appendChild(this.renderPlayerFamilyCard());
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
        const lLvl = getRoleLevel(v.roleSkills.livestock);
        const gLvl = getRoleLevel(v.roleSkills.gather);
        const mLvl = getRoleLevel(v.roleSkills.mine);
        const tLvl = getRoleLevel(v.roleSkills.trade);
        const grdLvl = getRoleLevel(v.roleSkills.guard);
        const combat = getVillagerCombatStats(v);
        const weaponName = v.equipment.weapon ? getItemDef(v.equipment.weapon).name : 'Unarmed';
        const armorName = v.equipment.armor ? getItemDef(v.equipment.armor).name : 'Cloth Tunic';
        const isPlayerSpouse = this.villagers.isPlayerSpouse(v);
        const isPlayersChild = this.villagers.isPlayerChild(v);
        const spouse = v.spouseId && !isPlayerSpouse ? this.villagers.getById(v.spouseId) : undefined;
        const homeInst = v.homeBuildingId ? this.buildings.get(v.homeBuildingId) : undefined;
        const homeName = homeInst ? this.buildings.getCurrentTierDef(homeInst).name : 'No Bed Assigned';
        const card = document.createElement('div');
        card.className = `village-roster-card${v.status === 'visiting' ? ' is-visitor' : ''}`;
        card.innerHTML = `
          <div class="village-roster-top">
            <img class="village-portrait-sm" src="${this.portraitUrl(v)}" alt="${this.escapeAttr(v.name)}" />
            <div class="village-roster-main">
              <div class="village-roster-name-row">
                <strong>${this.escapeAttr(v.name)}</strong>
                <span class="inv-cat-tag">${v.lifeStage.toUpperCase()} · ${v.gender === 'female' ? 'F' : 'M'}</span>
                <span class="village-trait-pill">${trait.name}</span>
                ${v.ailment ? `<span class="villager-ailment-pill${v.ailment.progress >= 65 ? ' critical' : ''}">⚠ ${AILMENT_DEFS[v.ailment.kind].name} ${Math.round(v.ailment.progress)}%</span>` : ''}
                ${isPlayerSpouse ? `<span class="family-spouse-pill">♥ YOUR SPOUSE</span>` : spouse ? `<span class="village-family-pill">♥ ${this.escapeAttr(spouse.name)}</span>` : ''}
                ${isPlayersChild ? `<span class="family-child-pill">★ YOUR CHILD</span>` : ''}
              </div>
              <div class="village-roster-sub">
                ${this.renderHearts(v.friendship)}
                <span>HP ${Math.round(v.hp)}/${combat.maxHp} · DEF ${combat.defense}% · ATK ${combat.attackDamage}</span>
                <span>· ${homeName} · ${v.taskLabel}</span>
              </div>
              <div class="village-gear-mini">
                <span>Wep: ${weaponName}</span>
                <span>· Armor: ${armorName}</span>
              </div>
              <div class="village-skills-mini">
                <span>Build: ${bLvl.rankName}</span>
                <span>Farm: ${fLvl.rankName}</span>
                ${v.roleSkills.livestock > 0 ? `<span>Livestock: ${lLvl.rankName}</span>` : ''}
                <span>Gather: ${gLvl.rankName}</span>
                <span>Mine: ${mLvl.rankName}</span>
                ${v.duty === 'trader' || v.roleSkills.trade > 0 ? `<span>Trader: ${tLvl.rankName}</span>` : ''}
                ${v.duty === 'fisher' || v.roleSkills.fish > 0 ? `<span>Fisher: ${getRoleLevel(v.roleSkills.fish).rankName}</span>` : ''}
                ${v.duty === 'healer' || v.roleSkills.healer > 0 ? `<span>Healer: ${getRoleLevel(v.roleSkills.healer).rankName}</span>` : ''}
                ${v.duty === 'scout' || v.roleSkills.scout > 0 ? `<span>Scout: ${getRoleLevel(v.roleSkills.scout).rankName}</span>` : ''}
                <span>Guard: ${grdLvl.rankName}</span>
              </div>
              ${
                v.status === 'resident' && v.temporaryAllyTimer === undefined && v.lifeStage === 'adult'
                  ? `<div class="village-duty-bar" data-vid="${v.id}">
                      ${(['civilian', 'scout', 'healer', 'rancher', 'trader', 'fisher', 'guard', 'soldier'] as VillagerDuty[])
                        .map(
                          (d) =>
                            `<button type="button" class="village-duty-btn duty-${d}${v.duty === d ? ' active' : ''}" data-duty="${d}" title="${VILLAGER_DUTY_META[d].description}">${VILLAGER_DUTY_META[d].label}</button>`,
                        )
                        .join('')}
                    </div>`
                  : ''
              }
            </div>
            <button type="button" class="pixel-btn village-inspect-btn">${v.status === 'visiting' ? 'Greet' : 'Talk'}</button>
          </div>
        `;
        card.querySelectorAll<HTMLButtonElement>('.village-duty-btn').forEach((btn) => {
          btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const duty = btn.dataset.duty as VillagerDuty;
            if (this.callbacks.onSetVillagerDuty) {
              this.callbacks.onSetVillagerDuty(v.id, duty);
            } else {
              this.villagers.setVillagerDuty(v.id, duty);
            }
          });
        });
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
      if (housing.totalBeds <= residents.length) {
        const houseHint = document.createElement('div');
        houseHint.className = 'village-captive-hint';
        houseHint.textContent = `Build a Small House (3 beds, Family Home), Timber Longhouse (6 beds, Group Dwelling), Forge, or Granary for more beds.`;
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
    const canGift =
      sel && sel.def.category !== 'tool' && sel.def.category !== 'weapon' && sel.def.category !== 'armor';
    const combat = getVillagerCombatStats(v);
    const settlement = this.callbacks.getSettlementSnapshot?.();
    const housing = this.villagers.getHousingSummary(this.buildings, settlement?.bonusBeds ?? 0);
    const hasOpenBed = housing.totalBeds > this.villagers.getResidents().length;
    const isPlayerSpouse = this.villagers.isPlayerSpouse(v);
    const isPlayersChild = this.villagers.isPlayerChild(v);
    const spouse = v.spouseId && !isPlayerSpouse ? this.villagers.getById(v.spouseId) : undefined;
    const homeInst = v.homeBuildingId ? this.buildings.get(v.homeBuildingId) : undefined;
    const homeInfo = homeInst ? getBuildingBedInfo(homeInst, this.buildings) : null;
    const homeName = homeInst ? this.buildings.getCurrentTierDef(homeInst).name : 'Unassigned';
    const homeOccupants = homeInst ? this.villagers.getHomeOccupantCount(homeInst.id) : 0;
    const playerAlreadyMarried = this.villagers.getPlayerSpouse() !== null;
    const promiseRingCount = this.callbacks.getPromiseRingCount?.() ?? 0;
    const proposeCheck = this.villagers.canProposeTo(v.id, this.buildings);
    const eligiblePartner =
      v.status === 'resident' && v.lifeStage === 'adult' && !v.spouseId
        ? this.villagers
            .getResidents()
            .find(
              (r) =>
                r.id !== v.id &&
                r.lifeStage === 'adult' &&
                !r.spouseId &&
                !this.villagers.areCloseRelatives(v, r),
            )
        : undefined;
    const canMarry = Boolean(eligiblePartner && housing.availableFamilyHomes > 0);
    const canHaveChild = Boolean(
      spouse &&
        homeInst &&
        homeInfo &&
        homeInfo.housingKind === 'family_home' &&
        homeOccupants < homeInfo.beds,
    );
    const giftCd = Math.ceil(this.villagers.playerFamily.spouseGiftCooldownSec);
    const childCd = Math.ceil(this.villagers.playerFamily.childCooldownSec);
    const canHavePlayerKid = Boolean(
      isPlayerSpouse && homeInst && homeInfo && homeOccupants < homeInfo.beds && childCd <= 0,
    );
    const growth = this.getGrowthMeta(v);
    const otherParentId = isPlayersChild ? v.parentIds?.find((pid) => !isPlayerSpouseId(pid)) : undefined;
    const otherParent = otherParentId ? this.villagers.getById(otherParentId) : undefined;

    const renderEquipSlotHtml = (slot: 'weapon' | 'armor'): string => {
      const equippedId = v.equipment[slot];
      const equippedDef = equippedId ? getItemDef(equippedId) : null;
      const available = this.callbacks.getAvailableEquipment?.(slot) ?? [];
      const slotLabel = slot === 'weapon' ? 'Weapon' : 'Armor';
      const emptyLabel = slot === 'weapon' ? 'Unarmed (Base 4 ATK)' : 'Cloth Tunic (0% DEF)';
      const statSummary = equippedDef
        ? slot === 'weapon'
          ? `ATK +${equippedDef.attackPower ?? 0}`
          : `+${equippedDef.bonusMaxHp ?? 0} HP · ${equippedDef.defense ?? 0}% DEF`
        : '';
      const choiceButtons = available
        .map((entry) => {
          const def = getItemDef(entry.itemId);
          const tag =
            slot === 'weapon'
              ? `+${def.attackPower ?? 0} ATK`
              : `+${def.bonusMaxHp ?? 0} HP/${def.defense ?? 0}% DEF`;
          return `<button type="button" class="villager-equip-chip" data-equip-slot="${slot}" data-equip-id="${entry.itemId}" title="${def.description}"><img src="${def.iconPath}" alt="" /><span>${def.name}</span><small>${tag} (×${entry.count})</small></button>`;
        })
        .join('');
      return `
        <div class="villager-equip-row">
          <div class="villager-equip-slot">
            <span class="villager-equip-label">${slotLabel}:</span>
            ${
              equippedDef
                ? `<span class="villager-equip-current"><img src="${equippedDef.iconPath}" alt="" /><strong>${equippedDef.name}</strong> <small>${statSummary}</small></span>
                   <button type="button" class="pixel-btn villager-unequip-btn" data-equip-slot="${slot}" data-equip-id="">Unequip</button>`
                : `<span class="villager-equip-empty">${emptyLabel}</span>`
            }
          </div>
          ${
            choiceButtons
              ? `<div class="villager-equip-choices">${choiceButtons}</div>`
              : `<div class="villager-equip-none">No spare ${slotLabel.toLowerCase()} in Pack/Town Chests — craft at Workbench.</div>`
          }
        </div>
      `;
    };

    const skills: Array<[string, number]> = [
      ['Builder', v.roleSkills.build],
      ['Farmer', v.roleSkills.farm],
      ['Rancher', v.roleSkills.livestock],
      ['Trader', v.roleSkills.trade],
      ['Fisher', v.roleSkills.fish],
      ['Forester', v.roleSkills.gather],
      ['Guard', v.roleSkills.guard],
      ['Healer', v.roleSkills.healer],
    ];
    const tPerks = getTraderPerks(v.roleSkills.trade);
    const hPerks = getHealerPerks(v.roleSkills.healer);
    const availMeds = v.status === 'resident' && (v.ailment || v.hp < combat.maxHp) ? this.callbacks.getAvailableMedicines?.() ?? [] : [];
    const ailmentBannerHtml =
      v.status === 'resident' && v.ailment
        ? (() => {
            const aDef = AILMENT_DEFS[v.ailment.kind];
            const medBtns = availMeds
              .map((m) => {
                const mDef = getItemDef(m.itemId);
                return `<button type="button" class="pixel-btn villager-treat-btn" data-treat-id="${m.itemId}">Treat: ${mDef.name} (×${m.count})</button>`;
              })
              .join('');
            return `<div class="villager-ailment-banner${v.ailment.progress >= 65 ? ' critical' : ''}">
              <div><strong>⚠ ${aDef.name} (Tier ${aDef.minMedicineTier})</strong> · Progress ${Math.round(v.ailment.progress)}%${v.ailment.stabilizedTimerSec > 0 ? ` · Stabilized (${Math.ceil(v.ailment.stabilizedTimerSec)}s)` : ''}</div>
              <div class="village-task-desc">${aDef.summary}</div>
              ${medBtns ? `<div class="villager-treat-row">${medBtns}</div>` : `<div class="villager-equip-none">No medicine in Pack/Town Chests — brew at Infirmary [E] or Campfire!</div>`}
            </div>`;
          })()
        : '';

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
            ${isPlayerSpouse ? `<span class="family-spouse-pill">♥ YOUR SPOUSE</span>` : ''}
            ${isPlayersChild ? `<span class="family-child-pill">★ YOUR CHILD</span>` : ''}
            ${this.renderHearts(v.friendship)}
            <span class="villager-hp-pill">HP ${Math.round(v.hp)}/${combat.maxHp} · DEF ${combat.defense}% · ATK ${combat.attackDamage}</span>
          </div>
          <div class="village-task-desc">${trait.description}</div>
          ${ailmentBannerHtml}
          <div class="villager-current-job">Current Activity: <strong>${v.taskLabel}</strong> · Home: <strong>${homeName}${homeInfo && homeInfo.beds > 0 ? ` (${homeOccupants}/${homeInfo.beds} Beds)` : ''}</strong></div>
          ${
            v.status === 'resident' && v.temporaryAllyTimer === undefined
              ? v.lifeStage === 'adult'
                ? `<div class="village-duty-bar talk-duty-bar">
                    ${(['civilian', 'scout', 'healer', 'rancher', 'trader', 'fisher', 'guard', 'soldier'] as VillagerDuty[])
                      .map(
                        (d) =>
                          `<button type="button" class="village-duty-btn duty-${d}${v.duty === d ? ' active' : ''}" data-duty="${d}" title="${VILLAGER_DUTY_META[d].description}">${VILLAGER_DUTY_META[d].label}</button>`,
                      )
                      .join('')}
                  </div>
                  <div class="villager-equip-box">
                    <div class="villager-equip-head">${isPlayerSpouse ? '♥ YOUR SPOUSE &amp; FAMILY' : !playerAlreadyMarried && !isPlayersChild && !spouse ? 'COURT &amp; MARRY · FAMILY &amp; HOME' : 'FAMILY &amp; HOME'}</div>
                    ${
                      isPlayerSpouse
                        ? `<div class="villager-family-row">
                            <span>♥ Married to <strong>You</strong> · ${homeName} (${homeOccupants}/${homeInfo?.beds ?? 0} Beds)</span>
                          </div>
                          <div class="family-actions-row">
                            <button type="button" class="pixel-btn village-primary-btn" id="talk-spouse-follow">${this.villagers.playerFamily.spouseFollowing ? 'Return to Village Duty' : 'Adventure Together (Follow)'}</button>
                            <button type="button" class="pixel-btn" id="talk-spouse-care" ${giftCd > 0 ? 'disabled' : ''}>${giftCd > 0 ? `Care Package (${giftCd}s)` : 'Claim Care Package'}</button>
                          </div>
                          ${
                            homeInst && homeInfo && homeOccupants < homeInfo.beds
                              ? `<div class="family-child-form">
                                  <input type="text" class="family-name-input" id="talk-child-name" name="childName" maxlength="18" placeholder="Child name (optional)" />
                                  <select class="family-gender-select" id="talk-child-gender" name="childGender">
                                    <option value="random">Random</option>
                                    <option value="female">Girl</option>
                                    <option value="male">Boy</option>
                                  </select>
                                  <button type="button" class="pixel-btn village-primary-btn" id="talk-player-child-btn" ${canHavePlayerKid ? '' : 'disabled'}>${childCd > 0 ? `Wait ${childCd}s` : 'Welcome Child'}</button>
                                </div>`
                              : `<span class="villager-equip-none">${homeInfo?.housingKind === 'family_home' ? `Home full (${homeOccupants}/${homeInfo.beds} Beds) — upgrade to Family Homestead (5 Beds)` : 'Claim a private Family Home to welcome children'}</span>`
                          }`
                        : spouse
                          ? `<div class="villager-family-row">
                              <span>♥ Married to <strong>${this.escapeAttr(spouse.name)}</strong> · ${homeName} (${homeOccupants}/${homeInfo?.beds ?? 0} Beds)</span>
                              ${
                                canHaveChild
                                  ? `<button type="button" class="pixel-btn village-primary-btn villager-child-btn" id="villager-child-btn">Welcome Child</button>`
                                  : `<span class="villager-equip-none">${homeInfo?.housingKind === 'family_home' ? 'Home full — upgrade to Family Homestead (5 Beds)' : 'Needs a private Family Home'}</span>`
                              }
                            </div>`
                          : `${
                              !playerAlreadyMarried && !isPlayersChild
                                ? `<div class="family-reqs-row">
                                    <span class="family-req-chip${proposeCheck.hasHearts ? ' met' : ''}">${proposeCheck.hasHearts ? '✓ ' : ''}4+ Hearts (${v.friendship}/${PLAYER_MARRIAGE_MIN_FRIENDSHIP})</span>
                                    <span class="family-req-chip${promiseRingCount > 0 ? ' met' : ''}">${promiseRingCount > 0 ? '✓ ' : ''}Promise Ring (×${promiseRingCount})</span>
                                    <span class="family-req-chip${proposeCheck.hasHome ? ' met' : ''}">${proposeCheck.hasHome ? '✓ ' : ''}Family Home</span>
                                  </div>
                                  <div class="villager-family-row">
                                    <button type="button" class="pixel-btn village-primary-btn villager-marry-btn" id="villager-propose-btn" ${proposeCheck.ok && promiseRingCount > 0 ? '' : 'disabled'}>
                                      ♥ Propose Marriage to ${this.escapeAttr(v.name)}
                                    </button>
                                  </div>`
                                : ''
                            }
                            <div class="villager-family-row">
                              ${
                                canMarry && eligiblePartner
                                  ? `<button type="button" class="pixel-btn villager-marry-btn" id="villager-marry-btn" data-partner="${eligiblePartner.id}">Matchmake: ${this.escapeAttr(v.name)} &amp; ${this.escapeAttr(eligiblePartner.name)}</button>`
                                  : `<span class="villager-equip-none">${
                                      housing.availableFamilyHomes <= 0
                                        ? 'Needs an available private Family Home (Small House / Family Homestead) for NPC marriage'
                                        : 'Needs another unmarried adult resident to matchmake'
                                    }</span>`
                              }
                            </div>`
                    }
                  </div>
                  ${
                    isPlayersChild
                      ? `<div class="villager-equip-box">
                          <div class="villager-equip-head">★ YOUR CHILD (Parents: You &amp; ${this.escapeAttr(otherParent?.name ?? 'Family')})</div>
                          <div class="family-child-form">
                            <input type="text" class="family-name-input" id="talk-rename-input" name="renameChild" maxlength="18" value="${this.escapeAttr(v.name)}" />
                            <button type="button" class="pixel-btn" id="talk-rename-btn">Rename</button>
                          </div>
                        </div>`
                      : ''
                  }
                  <div class="villager-equip-box">
                    <div class="villager-equip-head">EQUIPMENT · ${combat.baseMaxHp} Base + ${combat.traitBonusMaxHp} Trait + ${combat.xpBonusMaxHp} XP + ${combat.equipmentBonusMaxHp} Gear HP</div>
                    ${renderEquipSlotHtml('weapon')}
                    ${renderEquipSlotHtml('armor')}
                  </div>`
                : `<div class="villager-equip-box">
                    <div class="villager-equip-head">${isPlayersChild ? `★ YOUR CHILD · Parents: You &amp; ${this.escapeAttr(otherParent?.name ?? 'Family')}` : `GROWING UP (${v.lifeStage.toUpperCase()})`}</div>
                    <div class="family-child-top">
                      <span>${growth.label}</span>
                    </div>
                    <div class="family-growth-track"><div class="family-growth-fill" style="width:${growth.pct}%"></div></div>
                    ${
                      isPlayersChild
                        ? `<div class="village-task-desc">Mentorship Focus (earns +6 XP every 20s):</div>
                           <div class="family-mentor-bar">
                             ${CHILD_MENTORSHIP_OPTIONS.map(
                               (opt) =>
                                 `<button type="button" class="family-mentor-btn${v.mentorshipFocus === opt.id ? ' active' : ''}" data-kid-id="${v.id}" data-focus="${opt.id}">${opt.shortLabel}</button>`,
                             ).join('')}
                           </div>
                           <div class="family-child-form">
                             <input type="text" class="family-name-input" id="talk-rename-input" name="renameChild" maxlength="18" value="${this.escapeAttr(v.name)}" />
                             <button type="button" class="pixel-btn" id="talk-rename-btn">Rename</button>
                           </div>`
                        : ''
                    }
                  </div>`
              : ''
          }
          <div class="villager-skill-grid">
            ${skills
              .map(([label, xp]) => {
                const info = getRoleLevel(xp);
                return `<div class="villager-skill-chip"><span>${label}</span><strong>${info.rankName}</strong></div>`;
              })
              .join('')}
          </div>
          ${
            v.duty === 'scout' || v.roleSkills.scout >= 30
              ? (() => {
                  const sPerks = getScoutPerks(v.roleSkills.scout);
                  return `<div class="bld-prog-hint">Scout Perks (${sPerks.rankName}): ${Math.round(sPerks.speedMult * 100)}% Travel Speed · ${sPerks.visionRadius.toFixed(1)}t Fog Reveal Radius</div>`;
                })()
              : ''
          }
          ${
            v.duty === 'trader' || tPerks.level >= 2
              ? `<div class="bld-prog-hint">Trader Perks (${tPerks.rankName}): ${tPerks.handPushCapacity} Hand-Push Cap · ${Math.round(tPerks.loadSpeedMult * 100)}% Load Speed · +${Math.round(tPerks.negotiationBonus * 100)}% Payout · +${tPerks.bonusStanding} Standing</div>`
              : ''
          }
          ${
            v.duty === 'healer' || hPerks.level >= 2
              ? `<div class="bld-prog-hint">Healer Perks (${hPerks.rankName}): ${Math.round(hPerks.triageSpeedMult * 100)}% Triage Speed · +${hPerks.hpRestore} HP · ${Math.round(hPerks.saveDoseChance * 100)}% Save Dose · +${hPerks.extraImmunitySec}s Immunity${hPerks.canAutoBrewAtT1 ? ' · Auto-Brews at T1!' : ''}</div>`
              : ''
          }
        </div>
      </div>
      <div class="villager-dialogue-box">${dialogue}</div>
      <div class="villager-talk-actions">
        ${
          v.status === 'visiting'
            ? `
          <button type="button" class="pixel-btn village-primary-btn" id="villager-recruit-btn" ${hasOpenBed ? '' : 'disabled'}>
            ${hasOpenBed ? 'Welcome to Village (+1 Resident)' : 'Need Open Bed (House / Longhouse / Shop)'}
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

    this.talkBodyEl.querySelectorAll<HTMLButtonElement>('[data-treat-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const medId = btn.dataset.treatId as ItemId;
        if (medId) this.callbacks.onTreatVillager?.(v.id, medId);
      });
    });

    this.talkBodyEl.querySelectorAll<HTMLButtonElement>('.village-duty-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const duty = btn.dataset.duty as VillagerDuty;
        if (this.callbacks.onSetVillagerDuty) {
          this.callbacks.onSetVillagerDuty(v.id, duty);
        } else {
          this.villagers.setVillagerDuty(v.id, duty);
        }
      });
    });

    this.talkBodyEl.querySelectorAll<HTMLButtonElement>('[data-equip-slot]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const slot = btn.dataset.equipSlot as 'weapon' | 'armor';
        const rawId = btn.dataset.equipId ?? '';
        const itemId = rawId ? (rawId as ItemId) : null;
        if (this.callbacks.onEquipVillagerItem) {
          this.callbacks.onEquipVillagerItem(v.id, slot, itemId);
        } else {
          this.villagers.equipVillagerItem(v.id, slot, itemId);
        }
      });
    });

    const proposeBtn = this.talkBodyEl.querySelector('#villager-propose-btn') as HTMLButtonElement | null;
    if (proposeBtn) {
      proposeBtn.addEventListener('click', () => {
        this.callbacks.onProposeMarriage?.(v.id);
      });
    }

    (this.talkBodyEl.querySelector('#talk-spouse-follow') as HTMLButtonElement | null)?.addEventListener('click', () => {
      this.callbacks.onToggleSpouseFollow?.();
    });
    (this.talkBodyEl.querySelector('#talk-spouse-care') as HTMLButtonElement | null)?.addEventListener('click', () => {
      this.callbacks.onClaimSpouseCarePackage?.();
    });
    (this.talkBodyEl.querySelector('#talk-player-child-btn') as HTMLButtonElement | null)?.addEventListener('click', () => {
      const nameInput = this.talkBodyEl.querySelector('#talk-child-name') as HTMLInputElement | null;
      const genderSel = this.talkBodyEl.querySelector('#talk-child-gender') as HTMLSelectElement | null;
      this.callbacks.onHavePlayerChild?.(
        nameInput?.value ?? '',
        (genderSel?.value as 'male' | 'female' | 'random' | undefined) ?? 'random',
      );
    });
    (this.talkBodyEl.querySelector('#talk-rename-btn') as HTMLButtonElement | null)?.addEventListener('click', () => {
      const input = this.talkBodyEl.querySelector('#talk-rename-input') as HTMLInputElement | null;
      if (input?.value) this.callbacks.onRenameChild?.(v.id, input.value);
    });
    this.talkBodyEl.querySelectorAll<HTMLButtonElement>('.family-mentor-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const kidId = btn.dataset.kidId ?? '';
        const focus = btn.dataset.focus as ChildMentorshipFocus;
        if (kidId && focus) this.callbacks.onSetChildMentorship?.(kidId, focus);
      });
    });

    const marryBtn = this.talkBodyEl.querySelector('#villager-marry-btn') as HTMLButtonElement | null;
    if (marryBtn) {
      marryBtn.addEventListener('click', () => {
        const partnerId = marryBtn.dataset.partner ?? '';
        if (!partnerId) return;
        if (this.callbacks.onMarryVillager) {
          this.callbacks.onMarryVillager(v.id, partnerId);
        } else {
          this.villagers.tryMarryVillagers(v.id, partnerId, this.buildings);
        }
      });
    }

    const childBtn = this.talkBodyEl.querySelector('#villager-child-btn') as HTMLButtonElement | null;
    if (childBtn) {
      childBtn.addEventListener('click', () => {
        if (this.callbacks.onHaveChild) {
          this.callbacks.onHaveChild(v.id);
        } else {
          this.villagers.tryHaveChild(v.id, this.buildings);
        }
      });
    }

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
