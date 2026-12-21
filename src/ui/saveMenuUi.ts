import type { SaveSlotId } from '../sim/saveSchema';
import type { SlotSummary } from '../engine/saveStorage';

export interface SaveMenuCallbacks {
  getSlotSummaries: () => SlotSummary[];
  onToggleOpen: (open: boolean) => void;
  onSaveSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onExportSlot: (slotId: SaveSlotId) => void;
  onImportJsonText: (jsonText: string) => void;
  onNewWorld: () => void;
}

const SLOT_TITLES: Record<SaveSlotId, string> = {
  autosave: 'Auto-Save / Quick Save (F5)',
  'slot-1': 'World Slot 1',
  'slot-2': 'World Slot 2',
  'slot-3': 'World Slot 3',
};

function formatSeason(season: string): string {
  return season.charAt(0).toUpperCase() + season.slice(1);
}

function formatPlayTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const mins = Math.floor(s / 60);
  const hrs = Math.floor(mins / 60);
  if (hrs > 0) return `${hrs}h ${mins % 60}m`;
  if (mins > 0) return `${mins}m ${s % 60}s`;
  return `${s}s`;
}

function formatSavedAgo(iso: string): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 10) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return new Date(ts).toLocaleDateString();
}

/**
 * Charming Clear-Sky Highland 40 pixel-art Save / Load System Menu (`Esc` / HUD Menu button).
 * Supports Auto-Save + 3 Manual World Slots, JSON Export/Import, and confirmed New World reset.
 */
export class SaveMenuUi {
  private readonly callbacks: SaveMenuCallbacks;
  private readonly modalBackdrop: HTMLDivElement;
  private readonly listEl: HTMLDivElement;
  private readonly fileInput: HTMLInputElement;
  private readonly newWorldBtn: HTMLButtonElement;
  private confirmNewWorld = false;
  private _isOpen = false;

  constructor(host: HTMLElement, callbacks: SaveMenuCallbacks) {
    this.callbacks = callbacks;

    this.modalBackdrop = document.createElement('div');
    this.modalBackdrop.className = 'inv-modal-backdrop hidden';

    const card = document.createElement('div');
    card.className = 'pixel-panel save-menu-card';

    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    header.innerHTML = `
      <div>
        <div class="inv-modal-title">World Saves &amp; System Menu</div>
        <div class="inv-modal-sub">Auto-saves every 60s &amp; at milestones · F5 Quick Save · F9 Quick Load</div>
      </div>
    `;
    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Resume [Esc]';
    closeBtn.addEventListener('click', () => this.setOpen(false));
    header.appendChild(closeBtn);

    this.listEl = document.createElement('div');
    this.listEl.className = 'save-slot-list';

    this.fileInput = document.createElement('input');
    this.fileInput.type = 'file';
    this.fileInput.accept = '.json,application/json';
    this.fileInput.style.display = 'none';
    this.fileInput.addEventListener('change', () => {
      const file = this.fileInput.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          this.callbacks.onImportJsonText(reader.result);
        }
      };
      reader.readAsText(file);
      this.fileInput.value = '';
    });

    const footer = document.createElement('div');
    footer.className = 'save-menu-footer';

    const importBtn = document.createElement('button');
    importBtn.type = 'button';
    importBtn.className = 'pixel-btn';
    importBtn.textContent = 'Import .json';
    importBtn.addEventListener('click', () => this.fileInput.click());

    this.newWorldBtn = document.createElement('button');
    this.newWorldBtn.type = 'button';
    this.newWorldBtn.className = 'pixel-btn bld-btn-danger';
    this.newWorldBtn.textContent = 'New World';
    this.newWorldBtn.addEventListener('click', () => {
      if (!this.confirmNewWorld) {
        this.confirmNewWorld = true;
        this.newWorldBtn.textContent = 'Click Again to Reset World';
        return;
      }
      this.confirmNewWorld = false;
      this.newWorldBtn.textContent = 'New World';
      this.setOpen(false);
      this.callbacks.onNewWorld();
    });

    const footerHint = document.createElement('span');
    footerHint.className = 'save-footer-hint';
    footerHint.textContent = 'Saves reload automatically on refresh';

    footer.append(importBtn, this.newWorldBtn, footerHint);
    card.append(header, this.listEl, footer, this.fileInput);
    this.modalBackdrop.appendChild(card);

    this.modalBackdrop.addEventListener('click', (ev) => {
      if (ev.target === this.modalBackdrop) this.setOpen(false);
    });

    host.appendChild(this.modalBackdrop);
  }

  get isOpen(): boolean {
    return this._isOpen;
  }

  toggle(): void {
    this.setOpen(!this._isOpen);
  }

  setOpen(open: boolean): void {
    if (this._isOpen === open) return;
    this._isOpen = open;
    this.confirmNewWorld = false;
    this.newWorldBtn.textContent = 'New World';
    this.modalBackdrop.classList.toggle('hidden', !open);
    if (open) this.render();
    this.callbacks.onToggleOpen(open);
  }

  render(): void {
    const summaries = this.callbacks.getSlotSummaries();
    this.listEl.innerHTML = '';

    for (const { slotId, meta } of summaries) {
      const row = document.createElement('div');
      row.className = `save-slot-row${slotId === 'autosave' ? ' is-autosave' : ''}${meta ? '' : ' is-empty'}`;

      const info = document.createElement('div');
      info.className = 'save-slot-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'save-slot-title-row';
      titleRow.innerHTML = `
        <strong>${SLOT_TITLES[slotId]}</strong>
        <span class="save-slot-ago">${meta ? formatSavedAgo(meta.savedAtIso) : 'Empty'}</span>
      `;

      const detail = document.createElement('div');
      detail.className = 'save-slot-detail';
      if (meta) {
        const bldWord = meta.buildingCount === 1 ? 'Building' : 'Buildings';
        detail.textContent = `${formatSeason(meta.season)} · ${meta.timeLabel} · ${meta.locationLabel} · ${meta.buildingCount} ${bldWord} · Playtime ${formatPlayTime(meta.playTimeSec)}`;
      } else {
        detail.textContent =
          slotId === 'autosave'
            ? 'No auto-save yet — press F5 or wait for the next auto-save.'
            : 'No saved world in this slot.';
      }
      info.append(titleRow, detail);

      const actions = document.createElement('div');
      actions.className = 'save-slot-actions';

      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'pixel-btn save-btn-save';
      saveBtn.textContent = slotId === 'autosave' ? 'Save Now' : meta ? 'Overwrite' : 'Save';
      saveBtn.addEventListener('click', () => {
        this.callbacks.onSaveSlot(slotId);
        this.render();
      });
      actions.appendChild(saveBtn);

      const loadBtn = document.createElement('button');
      loadBtn.type = 'button';
      loadBtn.className = 'pixel-btn save-btn-load';
      loadBtn.textContent = 'Load';
      loadBtn.disabled = !meta;
      loadBtn.addEventListener('click', () => {
        this.setOpen(false);
        this.callbacks.onLoadSlot(slotId);
      });
      actions.appendChild(loadBtn);

      if (meta) {
        const exportBtn = document.createElement('button');
        exportBtn.type = 'button';
        exportBtn.className = 'pixel-btn';
        exportBtn.textContent = 'Export';
        exportBtn.addEventListener('click', () => this.callbacks.onExportSlot(slotId));
        actions.appendChild(exportBtn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'pixel-btn bld-btn-danger';
        delBtn.textContent = 'Del';
        delBtn.addEventListener('click', () => {
          this.callbacks.onDeleteSlot(slotId);
          this.render();
        });
        actions.appendChild(delBtn);
      }

      row.append(info, actions);
      this.listEl.appendChild(row);
    }
  }
}
