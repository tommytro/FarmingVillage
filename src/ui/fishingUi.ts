import { FISH_SPECIES, type ActiveFishingSession } from '../sim/fishing';

/**
 * Compact non-modal pixel-art Fishing HUD overlay anchored cleanly above the Quickbar.
 * Visible strictly while an active cast/bite/reel session is running.
 */
export class FishingUi {
  private readonly rootEl: HTMLElement;
  private readonly badgeEl: HTMLElement;
  private readonly hintEl: HTMLElement;
  private readonly trackWrapEl: HTMLElement;
  private readonly zoneEl: HTMLElement;
  private readonly fishEl: HTMLElement;
  private readonly progFillEl: HTMLElement;

  constructor(host: HTMLElement) {
    this.rootEl = document.createElement('div');
    this.rootEl.className = 'pixel-panel fishing-hud hidden';

    const topRow = document.createElement('div');
    topRow.className = 'fishing-hud-top';

    this.badgeEl = document.createElement('span');
    this.badgeEl.className = 'fishing-phase-badge';
    this.hintEl = document.createElement('span');
    this.hintEl.className = 'fishing-hint';
    topRow.append(this.badgeEl, this.hintEl);

    this.trackWrapEl = document.createElement('div');
    this.trackWrapEl.className = 'fishing-track-wrap';

    const reelBar = document.createElement('div');
    reelBar.className = 'fishing-reel-bar';
    this.zoneEl = document.createElement('div');
    this.zoneEl.className = 'fishing-sweet-zone';
    this.fishEl = document.createElement('div');
    this.fishEl.className = 'fishing-fish-pip';
    reelBar.append(this.zoneEl, this.fishEl);

    const progBar = document.createElement('div');
    progBar.className = 'fishing-progress-bar';
    this.progFillEl = document.createElement('div');
    this.progFillEl.className = 'fishing-progress-fill';
    progBar.appendChild(this.progFillEl);

    this.trackWrapEl.append(reelBar, progBar);
    this.rootEl.append(topRow, this.trackWrapEl);
    host.appendChild(this.rootEl);
  }

  update(session: ActiveFishingSession | null): void {
    if (!session) {
      this.rootEl.classList.add('hidden');
      return;
    }
    this.rootEl.classList.remove('hidden');

    const waterLabel =
      session.waterKind === 'ocean'
        ? 'Highland Ocean'
        : session.waterKind === 'lake'
          ? 'Highland Lake'
          : 'Woodland Pond';
    const bonusTag = session.inBoat ? ' · Rowboat' : session.onDock ? (session.dockTier >= 2 ? ' · Harbor Pier' : ' · Lake Dock') : '';

    if (session.phase === 'casting') {
      this.badgeEl.textContent = 'CASTING...';
      this.badgeEl.dataset.phase = 'casting';
      this.hintEl.textContent = `${waterLabel}${bonusTag}`;
      this.trackWrapEl.classList.add('hidden');
      return;
    }

    if (session.phase === 'waiting') {
      this.badgeEl.textContent = 'WAITING FOR BITE...';
      this.badgeEl.dataset.phase = 'waiting';
      this.hintEl.textContent = `${waterLabel}${bonusTag} · Move to cancel`;
      this.trackWrapEl.classList.add('hidden');
      return;
    }

    if (session.phase === 'biting') {
      this.badgeEl.textContent = '! BITE !';
      this.badgeEl.dataset.phase = 'biting';
      this.hintEl.textContent = 'Press Space / Click / E NOW!';
      this.trackWrapEl.classList.add('hidden');
      return;
    }

    // phase === 'reeling'
    const meta = FISH_SPECIES[session.targetFish];
    const inSweetSpot = Math.abs(session.fishPos - session.barPos) <= session.barWidth * 0.52;
    this.badgeEl.textContent = `REELING · ${meta.name.toUpperCase()}`;
    this.badgeEl.dataset.phase = 'reeling';
    this.hintEl.textContent = 'Hold Space / LMB to keep fish in green!';
    this.trackWrapEl.classList.remove('hidden');

    const zoneLeft = Math.max(0, (session.barPos - session.barWidth * 0.5) * 100);
    const zoneWidth = Math.max(6, session.barWidth * 100);
    this.zoneEl.style.left = `${zoneLeft}%`;
    this.zoneEl.style.width = `${zoneWidth}%`;
    this.zoneEl.classList.toggle('locked', inSweetSpot);

    this.fishEl.style.left = `${Math.max(0, Math.min(100, session.fishPos * 100))}%`;
    this.progFillEl.style.width = `${Math.max(0, Math.min(100, session.progress * 100))}%`;
  }
}
