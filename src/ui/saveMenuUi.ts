import type { SaveSlotId } from '../sim/saveSchema';
import {
  createRandomWorldSeed,
  DEFAULT_WORLD_GEN_TUNING,
  WORLD_SIZE_PRESETS,
  type WorldGenDensity,
  type WorldGenTuning,
  type WorldSizePreset,
} from '../sim/worldGen';
import type { SlotSummary } from '../engine/saveStorage';

export interface SaveMenuCallbacks {
  getSlotSummaries: () => SlotSummary[];
  getCurrentWorldSeed: () => string;
  onToggleOpen: (open: boolean) => void;
  onSaveSlot: (slotId: SaveSlotId) => void;
  onLoadSlot: (slotId: SaveSlotId) => void;
  onDeleteSlot: (slotId: SaveSlotId) => void;
  onExportSlot: (slotId: SaveSlotId) => void;
  onImportJsonText: (jsonText: string) => void;
  onNewWorld: (customSeed?: string, sizePreset?: WorldSizePreset, tuning?: WorldGenTuning) => void;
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
  private readonly currentSeedEl: HTMLElement;
  private readonly seedInput: HTMLInputElement;
  private readonly sizeSelect: HTMLSelectElement;
  private readonly tuningInputs: Record<keyof WorldGenTuning, HTMLInputElement>;
  private readonly tuningLabels: Record<keyof WorldGenTuning, HTMLElement>;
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

    // Procedural World Seed Bar (shows active seed + lets players roll or type a custom seed for New World!)
    const seedBar = document.createElement('div');
    seedBar.className = 'save-seed-bar';

    const curSeedWrap = document.createElement('div');
    curSeedWrap.className = 'save-seed-current';
    curSeedWrap.innerHTML = `<span class="save-seed-label">Current World Seed:</span>`;
    this.currentSeedEl = document.createElement('code');
    this.currentSeedEl.className = 'save-seed-code';
    this.currentSeedEl.textContent = 'HIGHLAND-1001';
    curSeedWrap.appendChild(this.currentSeedEl);

    const seedControls = document.createElement('div');
    seedControls.className = 'save-seed-controls';

    this.seedInput = document.createElement('input');
    this.seedInput.type = 'text';
    this.seedInput.maxLength = 32;
    this.seedInput.className = 'save-seed-input';
    this.seedInput.placeholder = 'New World Seed (blank = random)';
    this.seedInput.addEventListener('keydown', (ev) => {
      if (ev.key !== 'Escape') ev.stopPropagation();
    });
    this.seedInput.addEventListener('input', () => {
      this.confirmNewWorld = false;
      this.newWorldBtn.textContent = 'Generate New World';
    });

    this.sizeSelect = document.createElement('select');
    this.sizeSelect.className = 'save-seed-input';
    this.sizeSelect.style.maxWidth = '168px';
    for (const presetId of ['standard', 'large', 'huge'] as const) {
      const opt = document.createElement('option');
      opt.value = presetId;
      opt.textContent = WORLD_SIZE_PRESETS[presetId].label;
      this.sizeSelect.appendChild(opt);
    }

    const randomSeedBtn = document.createElement('button');
    randomSeedBtn.type = 'button';
    randomSeedBtn.className = 'pixel-btn';
    randomSeedBtn.textContent = 'Random Seed';
    randomSeedBtn.addEventListener('click', () => {
      this.seedInput.value = createRandomWorldSeed();
      this.confirmNewWorld = false;
      this.newWorldBtn.textContent = 'Generate New World';
    });

    seedControls.append(this.seedInput, this.sizeSelect, randomSeedBtn);

    const tuningGrid = document.createElement('div');
    tuningGrid.className = 'save-tuning-grid';
    const densityNames: readonly WorldGenDensity[] = ['low', 'normal', 'high'];
    const tuningMeta: Array<{ key: keyof WorldGenTuning; label: string }> = [
      { key: 'caveDensity', label: 'Caves' },
      { key: 'banditDensity', label: 'Strongholds' },
      { key: 'waterAbundance', label: 'Lakes/Water' },
      { key: 'wildlifeAbundance', label: 'Wilds/Orchards' },
    ];
    this.tuningInputs = {} as Record<keyof WorldGenTuning, HTMLInputElement>;
    this.tuningLabels = {} as Record<keyof WorldGenTuning, HTMLElement>;
    for (const meta of tuningMeta) {
      const wrap = document.createElement('div');
      wrap.className = 'save-tuning-item';
      const lbl = document.createElement('label');
      const nameSpan = document.createElement('span');
      nameSpan.textContent = meta.label;
      const valSpan = document.createElement('span');
      valSpan.textContent = 'Normal';
      lbl.append(nameSpan, valSpan);

      const slider = document.createElement('input');
      slider.type = 'range';
      slider.min = '0';
      slider.max = '2';
      slider.step = '1';
      slider.value = '1';
      slider.addEventListener('input', () => {
        const d = densityNames[Number(slider.value)] ?? 'normal';
        valSpan.textContent = d.charAt(0).toUpperCase() + d.slice(1);
        this.confirmNewWorld = false;
        this.newWorldBtn.textContent = 'Generate New World';
      });
      this.tuningInputs[meta.key] = slider;
      this.tuningLabels[meta.key] = valSpan;
      wrap.append(lbl, slider);
      tuningGrid.appendChild(wrap);
    }

    seedBar.append(curSeedWrap, seedControls, tuningGrid);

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
    this.newWorldBtn.textContent = 'Generate New World';
    this.newWorldBtn.addEventListener('click', () => {
      const typed = this.seedInput.value.trim();
      const preset = (this.sizeSelect.value as WorldSizePreset) || 'standard';
      const densityNames: readonly WorldGenDensity[] = ['low', 'normal', 'high'];
      const tuning: WorldGenTuning = {
        caveDensity: densityNames[Number(this.tuningInputs.caveDensity.value)] ?? DEFAULT_WORLD_GEN_TUNING.caveDensity,
        banditDensity: densityNames[Number(this.tuningInputs.banditDensity.value)] ?? DEFAULT_WORLD_GEN_TUNING.banditDensity,
        waterAbundance: densityNames[Number(this.tuningInputs.waterAbundance.value)] ?? DEFAULT_WORLD_GEN_TUNING.waterAbundance,
        wildlifeAbundance: densityNames[Number(this.tuningInputs.wildlifeAbundance.value)] ?? DEFAULT_WORLD_GEN_TUNING.wildlifeAbundance,
      };
      if (!this.confirmNewWorld) {
        this.confirmNewWorld = true;
        const pLbl = WORLD_SIZE_PRESETS[preset].label;
        this.newWorldBtn.textContent = typed
          ? `Click Again → "${typed.toUpperCase()}" (${pLbl})`
          : `Click Again → Random ${pLbl}`;
        return;
      }
      this.confirmNewWorld = false;
      this.newWorldBtn.textContent = 'Generate New World';
      this.seedInput.value = '';
      this.setOpen(false);
      this.callbacks.onNewWorld(typed || undefined, preset, tuning);
    });

    const footerHint = document.createElement('span');
    footerHint.className = 'save-footer-hint';
    footerHint.textContent = 'Saves reload automatically on refresh';

    footer.append(importBtn, this.newWorldBtn, footerHint);
    card.append(header, seedBar, this.listEl, footer, this.fileInput);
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
    this.newWorldBtn.textContent = 'Generate New World';
    this.modalBackdrop.classList.toggle('hidden', !open);
    if (open) this.render();
    this.callbacks.onToggleOpen(open);
  }

  render(): void {
    this.currentSeedEl.textContent = this.callbacks.getCurrentWorldSeed();
    const summaries = this.callbacks.getSlotSummaries();
    this.listEl.innerHTML = '';

    for (const { slotId, meta } of summaries) {
      const row = document.createElement('div');
      row.className = `save-slot-row${slotId === 'autosave' ? ' is-autosave' : ''}${meta ? '' : ' is-empty'}`;

      const info = document.createElement('div');
      info.className = 'save-slot-info';

      const titleRow = document.createElement('div');
      titleRow.className = 'save-slot-title-row';

      const titleEl = document.createElement('strong');
      titleEl.textContent = SLOT_TITLES[slotId];
      titleRow.appendChild(titleEl);

      if (meta?.worldSeed) {
        const seedBadge = document.createElement('span');
        seedBadge.className = 'save-slot-seed-tag';
        seedBadge.textContent = `Seed: ${meta.worldSeed}`;
        titleRow.appendChild(seedBadge);
      }

      const agoEl = document.createElement('span');
      agoEl.className = 'save-slot-ago';
      agoEl.textContent = meta ? formatSavedAgo(meta.savedAtIso) : 'Empty';
      titleRow.appendChild(agoEl);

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
