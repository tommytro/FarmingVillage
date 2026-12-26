import type { PlayerStats } from '../sim/playerStats';
import {
  canUnlockSkill,
  getSkillDef,
  SKILL_BRANCHES,
  SKILL_TREE,
  type SkillId,
} from '../sim/skills';

export interface SkillTreeUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  onSkillUnlocked: (message: string) => void;
  onSkillsReset: (refunded: number) => void;
}

/**
 * Clear-Sky Highland 40 Player Skill Tree Modal (`T` hotkey or `Skills [T]` / XP Bar click).
 * 3 Branches × 3 Tiers: Warrior (Combat) · Pioneer (Gathering & Building) · Steward (Vitality, Trade & Defense).
 */
export class SkillTreeUi {
  isOpen = false;

  private readonly playerStats: PlayerStats;
  private readonly callbacks: SkillTreeUiCallbacks;
  private readonly backdropEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly summaryEl: HTMLElement;
  private readonly gridEl: HTMLElement;
  private readonly resetBtn: HTMLButtonElement;

  constructor(root: HTMLElement, playerStats: PlayerStats, callbacks: SkillTreeUiCallbacks) {
    this.playerStats = playerStats;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.close();
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel skill-modal-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `<div class="inv-modal-title">Hero Skill Tree</div>`;
    this.metaEl = document.createElement('div');
    this.metaEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.metaEl);

    const actions = document.createElement('div');
    actions.className = 'map-header-actions';
    this.resetBtn = document.createElement('button');
    this.resetBtn.type = 'button';
    this.resetBtn.className = 'pixel-btn bld-btn-danger';
    this.resetBtn.textContent = 'Reset Skills';
    this.resetBtn.addEventListener('click', () => {
      const refunded = this.playerStats.respecSkills();
      if (refunded > 0) this.callbacks.onSkillsReset(refunded);
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [T / Esc]';
    closeBtn.addEventListener('click', () => this.close());
    actions.append(this.resetBtn, closeBtn);
    header.append(titleWrap, actions);

    this.summaryEl = document.createElement('div');
    this.summaryEl.className = 'skill-summary-bar';

    this.gridEl = document.createElement('div');
    this.gridEl.className = 'skill-branches-grid';

    card.append(header, this.summaryEl, this.gridEl);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    this.playerStats.subscribe(() => {
      if (this.isOpen) this.render();
    });
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }

  open(): void {
    this.isOpen = true;
    this.backdropEl.classList.remove('hidden');
    this.render();
    this.callbacks.onToggleOpen(true);
  }

  close(): void {
    if (!this.isOpen) return;
    this.isOpen = false;
    this.backdropEl.classList.add('hidden');
    this.callbacks.onToggleOpen(false);
  }

  private render(): void {
    const sp = this.playerStats.skillPoints;
    const spent = this.playerStats.getSpentSkillPoints();
    const b = this.playerStats.getSkillBonuses();

    this.metaEl.textContent = `Level ${this.playerStats.level} · Unspent Skill Points: ${sp} SP · Invested: ${spent} SP`;
    this.resetBtn.disabled = spent <= 0;

    const summaryBits: string[] = [];
    if (b.bonusMeleeAttack > 0) summaryBits.push(`ATK +${b.bonusMeleeAttack}`);
    if (b.bonusMaxHp > 0) summaryBits.push(`Max HP +${b.bonusMaxHp}`);
    if (b.damageReductionPct > 0) summaryBits.push(`Armor DR ${b.damageReductionPct}%`);
    if (b.moveSpeedMult > 1) summaryBits.push(`Speed +${Math.round((b.moveSpeedMult - 1) * 100)}%`);
    if (b.parryCritBonus > 0) summaryBits.push(`Parry Crit ${(1.75 + b.parryCritBonus).toFixed(2)}×`);
    if (b.bonusGatherPower > 0) summaryBits.push(`Gather +${b.bonusGatherPower}`);
    if (b.bonusBuildPower > 0) summaryBits.push(`Build +${b.bonusBuildPower}`);
    if (b.bonusHarvestProduce > 0) summaryBits.push(`Harvest +${b.bonusHarvestProduce}`);
    if (b.foodHealMult > 1) summaryBits.push(`Food +${Math.round((b.foodHealMult - 1) * 100)}%`);
    if (b.xpGainMult > 1) summaryBits.push(`XP +${Math.round((b.xpGainMult - 1) * 100)}%`);
    if (b.tradeDiscountBonus > 0) summaryBits.push(`Barter -${Math.round(b.tradeDiscountBonus * 100)}%`);
    if (b.villagerWorkSpeedMult > 1) summaryBits.push(`Villagers +${Math.round((b.villagerWorkSpeedMult - 1) * 100)}%`);
    if (b.towerDamageMult > 1) summaryBits.push(`Towers +${Math.round((b.towerDamageMult - 1) * 100)}%`);
    this.summaryEl.textContent =
      summaryBits.length > 0
        ? `Active Skill Bonuses: ${summaryBits.join(' · ')}`
        : 'No skills learned yet — earn Skill Points by leveling up from combat!';

    this.gridEl.innerHTML = '';
    for (const branch of SKILL_BRANCHES) {
      const col = document.createElement('div');
      col.className = 'skill-branch-col';
      col.style.setProperty('--branch-accent', branch.accentHex);

      const head = document.createElement('div');
      head.className = 'skill-branch-head';
      head.innerHTML = `
        <div class="skill-branch-name">${branch.name}</div>
        <div class="skill-branch-sub">${branch.subtitle}</div>
      `;
      col.appendChild(head);

      const nodes = SKILL_TREE.filter((s) => s.branch === branch.id).sort((a, bNode) => a.tier - bNode.tier);
      for (let i = 0; i < nodes.length; i++) {
        if (i > 0) {
          const arrow = document.createElement('div');
          arrow.className = 'skill-connector';
          arrow.textContent = '▼';
          col.appendChild(arrow);
        }
        const node = nodes[i];
        const rank = this.playerStats.getSkillRank(node.id);
        const check = canUnlockSkill(node.id, this.playerStats.skillRanks, sp);
        const stateCls =
          rank >= node.maxRank
            ? 'maxed'
            : check.ok
              ? 'available'
              : rank > 0
                ? 'unlocked'
                : 'locked';

        const card = document.createElement('div');
        card.className = `skill-node ${stateCls}`;

        let pips = '';
        for (let p = 0; p < node.maxRank; p++) {
          pips += `<span class="skill-pip${p < rank ? ' filled' : ''}"></span>`;
        }

        const prereqText =
          node.prereqId && this.playerStats.getSkillRank(node.prereqId) < 1
            ? `Requires: ${getSkillDef(node.prereqId).name}`
            : `Tier ${node.tier}`;

        card.innerHTML = `
          <div class="skill-node-top">
            <strong>${node.name}</strong>
            <span class="skill-rank-text">${rank}/${node.maxRank}</span>
          </div>
          <div class="skill-pips-row">${pips}</div>
          <div class="skill-node-effect">${node.perRankLabel}</div>
          <div class="skill-node-desc">${node.summary}</div>
          <div class="skill-node-foot">
            <span class="skill-prereq-lbl">${prereqText}</span>
          </div>
        `;

        const foot = card.querySelector('.skill-node-foot') as HTMLElement;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = `pixel-btn skill-learn-btn${check.ok ? ' bld-btn-primary ready' : ''}`;
        btn.disabled = !check.ok;
        btn.textContent =
          rank >= node.maxRank ? 'MAXED' : check.ok ? 'Learn (1 SP)' : sp < 1 && (!node.prereqId || this.playerStats.getSkillRank(node.prereqId) >= 1) ? 'Need 1 SP' : 'Locked';
        btn.addEventListener('click', () => {
          const res = this.playerStats.unlockSkill(node.id as SkillId);
          if (res.ok) {
            this.callbacks.onSkillUnlocked(`Learned ${node.name} (Rank ${res.newRank}/${node.maxRank})!`);
          }
        });
        foot.appendChild(btn);
        col.appendChild(card);
      }

      this.gridEl.appendChild(col);
    }
  }
}
