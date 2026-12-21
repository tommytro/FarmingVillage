import type { ZoomTier } from '../engine/camera';
import type { Season } from '../engine/palette';
import type { TimePreset, WeatherKind } from '../world/environment';

export interface HudCallbacks {
  onSeasonChange: (season: Season) => void;
  onTimePreset: (preset: TimePreset) => void;
  onToggleAutoCycle: () => void;
  onWeatherChange: (weather: WeatherKind) => void;
  onZoomChange: (tier: ZoomTier) => void;
  onOpenSystemMenu: () => void;
}

export class PrototypeHud {
  private readonly root: HTMLElement;
  private readonly seasonButtons = new Map<Season, HTMLButtonElement>();
  private readonly timeButtons = new Map<TimePreset | 'auto', HTMLButtonElement>();
  private readonly weatherButtons = new Map<WeatherKind, HTMLButtonElement>();
  private readonly zoomButtons = new Map<ZoomTier, HTMLButtonElement>();

  private readonly subtitleEl: HTMLElement;
  private readonly clockEl: HTMLElement;
  private readonly posEl: HTMLElement;
  private locationLabel = 'Forest Camp';
  private lastW = 480;
  private lastH = 270;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.root.innerHTML = '';

    const topRow = document.createElement('div');
    topRow.className = 'hud-row';

    // Top-Left: Village Title & Art Spec Badge
    const titlePanel = document.createElement('div');
    titlePanel.className = 'pixel-panel title-badge';
    titlePanel.innerHTML = `
      <div class="title-crest"></div>
      <div>
        <div class="title-main">FarmingVillage</div>
        <div class="title-sub">Forest Camp · 480×270 · 48×24 Iso</div>
      </div>
    `;
    this.subtitleEl = titlePanel.querySelector('.title-sub') as HTMLElement;
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'pixel-btn hud-menu-btn';
    menuBtn.textContent = 'Menu [Esc]';
    menuBtn.title = 'Save / Load World & System Menu (Esc)';
    menuBtn.addEventListener('click', () => {
      menuBtn.blur();
      callbacks.onOpenSystemMenu();
    });
    titlePanel.appendChild(menuBtn);

    // Top-Right: Environment Controls (Season, Time, Weather, Zoom)
    const envPanel = document.createElement('div');
    envPanel.className = 'pixel-panel env-controls';

    const makeGroup = <T extends string>(
      label: string,
      items: Array<{ id: T; text: string }>,
      map: Map<T, HTMLButtonElement>,
      onClick: (id: T) => void,
    ) => {
      const group = document.createElement('div');
      group.className = 'control-group';
      const lbl = document.createElement('span');
      lbl.className = 'control-label';
      lbl.textContent = label;
      const strip = document.createElement('div');
      strip.className = 'btn-strip';
      for (const item of items) {
        const btn = document.createElement('button');
        btn.className = 'pixel-btn';
        btn.type = 'button';
        btn.textContent = item.text;
        btn.addEventListener('click', () => {
          btn.blur();
          onClick(item.id);
        });
        map.set(item.id, btn);
        strip.appendChild(btn);
      }
      group.append(lbl, strip);
      return group;
    };

    envPanel.append(
      makeGroup<Season>(
        'Season',
        [
          { id: 'spring', text: 'Spr' },
          { id: 'summer', text: 'Sum' },
          { id: 'autumn', text: 'Aut' },
          { id: 'winter', text: 'Win' },
        ],
        this.seasonButtons,
        callbacks.onSeasonChange,
      ),
      makeGroup<TimePreset | 'auto'>(
        'Time',
        [
          { id: 'dawn', text: 'Dawn' },
          { id: 'day', text: 'Day' },
          { id: 'dusk', text: 'Dusk' },
          { id: 'night', text: 'Night' },
          { id: 'auto', text: 'Cycle' },
        ],
        this.timeButtons,
        (id) => {
          if (id === 'auto') callbacks.onToggleAutoCycle();
          else callbacks.onTimePreset(id);
        },
      ),
      makeGroup<WeatherKind>(
        'Weather',
        [
          { id: 'clear', text: 'Clear' },
          { id: 'overcast', text: 'Cloud' },
          { id: 'rain', text: 'Rain' },
          { id: 'snow', text: 'Snow' },
        ],
        this.weatherButtons,
        callbacks.onWeatherChange,
      ),
      makeGroup<ZoomTier>(
        'Zoom',
        [
          { id: 'closeup', text: 'Close' },
          { id: 'standard', text: 'Std' },
          { id: 'overview', text: 'City' },
        ],
        this.zoomButtons,
        callbacks.onZoomChange,
      ),
    );

    topRow.append(titlePanel, envPanel);

    // Bottom Row: Controls & Live Readout
    const bottomRow = document.createElement('div');
    bottomRow.className = 'hud-row hud-row-bottom';

    const controlsPanel = document.createElement('div');
    controlsPanel.className = 'pixel-panel controls-card';
    controlsPanel.innerHTML = `
      <span><span class="keycap">WASD</span> Move</span>
      <span><span class="keycap">LMB</span>/<span class="keycap">Space</span> Use Tool</span>
      <span><span class="keycap">E</span> Interact</span>
      <span><span class="keycap">1-9</span> Quickbar</span>
      <span><span class="keycap">I</span>/<span class="keycap">Tab</span> Pack</span>
      <span><span class="keycap">B</span> Build</span>
      <span><span class="keycap">F5</span> Save</span>
      <span><span class="keycap">Esc</span> Menu</span>
    `;

    const statusPanel = document.createElement('div');
    statusPanel.className = 'pixel-panel status-readout';
    this.clockEl = document.createElement('span');
    this.posEl = document.createElement('span');
    statusPanel.append(this.clockEl, this.posEl);

    bottomRow.append(controlsPanel, statusPanel);
    this.root.append(topRow, bottomRow);
  }

  setActiveSeason(season: Season): void {
    for (const [k, btn] of this.seasonButtons) {
      btn.classList.toggle('active', k === season);
    }
  }

  setActiveTime(mode: TimePreset | 'auto'): void {
    for (const [k, btn] of this.timeButtons) {
      btn.classList.toggle('active', k === mode);
    }
  }

  setActiveWeather(weather: WeatherKind): void {
    for (const [k, btn] of this.weatherButtons) {
      btn.classList.toggle('active', k === weather);
    }
  }

  setLocation(name: string): void {
    this.locationLabel = name;
    this.subtitleEl.textContent = `${this.locationLabel} · ${this.lastW}×${this.lastH} · 48×24 Iso`;
  }

  setActiveZoom(tier: ZoomTier, viewW?: number, viewH?: number): void {
    for (const [k, btn] of this.zoomButtons) {
      btn.classList.toggle('active', k === tier);
    }
    this.lastW = viewW ?? (tier === 'closeup' ? 480 : tier === 'standard' ? 640 : 960);
    this.lastH = viewH ?? (tier === 'closeup' ? 270 : tier === 'standard' ? 360 : 540);
    this.subtitleEl.textContent = `${this.locationLabel} · ${this.lastW}×${this.lastH} · 48×24 Iso`;
  }

  updateStatus(
    timeStr: string,
    tx: number,
    ty: number,
    z: number,
    facing: string,
    animState: string,
  ): void {
    this.clockEl.innerHTML = `Clock <strong>${timeStr}</strong>`;
    this.posEl.innerHTML = `Tile <strong>${tx.toFixed(1)}, ${ty.toFixed(1)}</strong> · Elev <strong>${z.toFixed(1)}</strong> · <strong>${facing}</strong> · <strong>${animState}</strong>`;
  }
}
