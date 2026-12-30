import type { ZoomTier } from '../engine/camera';
import type { Season } from '../engine/palette';
import type { RaidHudSnapshot } from '../sim/raids';
import type { DaySpeed, TimePreset, WeatherKind } from '../world/environment';

export interface HudCallbacks {
  onSeasonChange: (season: Season) => void;
  onTimePreset: (preset: TimePreset) => void;
  onToggleAutoCycle: () => void;
  onCycleSpeed: () => void;
  onWeatherChange: (weather: WeatherKind) => void;
  onZoomChange: (tier: ZoomTier) => void;
  onOpenSystemMenu: () => void;
  onOpenMap?: () => void;
  onOpenTownBoard?: () => void;
  onOpenDiplomacy?: () => void;
  onOpenLivestock?: () => void;
  onOpenSkills?: () => void;
  onOpenFestival?: () => void;
  onStartRaidNow?: () => void;
  onDebugDamage?: (amount: number) => void;
  onDebugGrantXp?: () => void;
  onDebugTriggerRaid?: () => void;
  onDebugEndRaid?: () => void;
  onDebugSpawnCaravan?: () => void;
  onDebugSpawnCityScout?: () => void;
  onDebugSpawnHerd?: () => void;
  onDebugSpawnFishing?: () => void;
  onDebugGoCoast?: () => void;
  onDebugTriggerSickness?: () => void;
  onDebugSpawnFamily?: () => void;
  onDebugWarpTerrace?: () => void;
  onDebugWarpShrine?: () => void;
  onDebugWarpStronghold?: () => void;
  onDebugWarpBriar?: () => void;
  onDebugWarpFrost?: () => void;
  onDebugWarpCave?: () => void;
  onDebugStartFestival?: () => void;
}

export class PrototypeHud {
  private readonly root: HTMLElement;
  private readonly seasonButtons = new Map<Season, HTMLButtonElement>();
  private readonly timeButtons = new Map<TimePreset | 'auto', HTMLButtonElement>();
  private speedButton!: HTMLButtonElement;
  private readonly weatherButtons = new Map<WeatherKind, HTMLButtonElement>();
  private readonly zoomButtons = new Map<ZoomTier, HTMLButtonElement>();

  private readonly subtitleEl: HTMLElement;
  private readonly hpBarPanelEl: HTMLElement;
  private readonly hpFillEl: HTMLElement;
  private readonly hpTextEl: HTMLElement;
  private readonly defBadgeEl: HTMLElement;
  private readonly coinsBadgeEl: HTMLElement;
  private readonly xpLevelEl: HTMLElement;
  private readonly xpPanelEl: HTMLElement;
  private readonly xpFillEl: HTMLElement;
  private readonly xpTextEl: HTMLElement;
  private readonly mountedPillEl: HTMLElement;
  private readonly familyPillEl: HTMLButtonElement;
  private readonly festivalPillEl: HTMLButtonElement;
  private readonly healthAlertPillEl: HTMLButtonElement;
  private readonly debugHpStripEl: HTMLElement;
  private readonly raidBannerEl: HTMLElement;
  private readonly raidBannerTitleEl: HTMLElement;
  private readonly raidBannerSubEl: HTMLElement;
  private readonly raidBannerFillEl: HTMLElement;
  private readonly raidBannerTrackEl: HTMLElement;
  private readonly raidStartNowBtn: HTMLButtonElement;
  private readonly clockEl: HTMLElement;
  private readonly posEl: HTMLElement;
  private locationLabel = 'Forest Camp';
  private biomeLabel = 'Highland Meadow';
  private settlementTierLabel = '';
  private lastW = 480;
  private lastH = 270;

  constructor(root: HTMLElement, callbacks: HudCallbacks) {
    this.root = root;
    this.root.innerHTML = '';

    const topRow = document.createElement('div');
    topRow.className = 'hud-row';

    const topLeftStack = document.createElement('div');
    topLeftStack.className = 'hud-top-left-stack';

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
    const mapBtn = document.createElement('button');
    mapBtn.type = 'button';
    mapBtn.className = 'pixel-btn hud-map-btn';
    mapBtn.textContent = 'Map [M]';
    mapBtn.title = 'Open Highland World Map (M)';
    mapBtn.addEventListener('click', () => {
      mapBtn.blur();
      callbacks.onOpenMap?.();
    });
    const townBtn = document.createElement('button');
    townBtn.type = 'button';
    townBtn.className = 'pixel-btn hud-town-btn';
    townBtn.textContent = 'Town [V]';
    townBtn.title = 'Open Town Task Board & Village Roster (V)';
    townBtn.addEventListener('click', () => {
      townBtn.blur();
      callbacks.onOpenTownBoard?.();
    });
    const diploBtn = document.createElement('button');
    diploBtn.type = 'button';
    diploBtn.className = 'pixel-btn hud-diplo-btn';
    diploBtn.textContent = 'Market [K]';
    diploBtn.title = 'Open Highland Market, City Requests & Diplomacy Hall (K)';
    diploBtn.addEventListener('click', () => {
      diploBtn.blur();
      callbacks.onOpenDiplomacy?.();
    });
    const barnBtn = document.createElement('button');
    barnBtn.type = 'button';
    barnBtn.className = 'pixel-btn hud-barn-btn';
    barnBtn.textContent = 'Barn [L]';
    barnBtn.title = 'Open Barn & Livestock Manager (L)';
    barnBtn.addEventListener('click', () => {
      barnBtn.blur();
      callbacks.onOpenLivestock?.();
    });
    const skillsBtn = document.createElement('button');
    skillsBtn.type = 'button';
    skillsBtn.className = 'pixel-btn hud-skills-btn';
    skillsBtn.textContent = 'Skills [T]';
    skillsBtn.title = 'Open Hero Skill Tree (T)';
    skillsBtn.addEventListener('click', () => {
      skillsBtn.blur();
      callbacks.onOpenSkills?.();
    });
    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'pixel-btn hud-menu-btn';
    menuBtn.textContent = 'Menu [Esc]';
    menuBtn.title = 'Save / Load World & System Menu (Esc)';
    menuBtn.addEventListener('click', () => {
      menuBtn.blur();
      callbacks.onOpenSystemMenu();
    });
    titlePanel.append(townBtn, barnBtn, diploBtn, skillsBtn, mapBtn, menuBtn);

    // Hero Vitality (HP) Bar right below Title Badge
    this.hpBarPanelEl = document.createElement('div');
    this.hpBarPanelEl.className = 'pixel-panel hud-hp-panel';
    this.hpBarPanelEl.innerHTML = `
      <svg class="hud-heart-svg" viewBox="0 0 11 10" width="16" height="15" shape-rendering="crispEdges" aria-hidden="true">
        <path fill="#1E2024" d="M2 0h2v1h1v1h1V1h1V0h2v1h1v1h1v3h-1v1H9v1H8v1H7v1H6v1H5V9H4V8H3V7H2V6H1V5H0V2h1V1h1V0z"/>
        <path fill="#C24A44" d="M2 1h2v1h1v1h1V2h1V1h2v1h1v3H9v1H8v1H7v1H6v1H5V8H4V7H3V6H2V5H1V2h1V1z"/>
        <path fill="#842C2C" d="M9 2h1v3H9v1H8v1H7v1H6v1H5V8h1V7h1V6h1V5h1V2z"/>
        <rect fill="#F5F2E0" x="2" y="2" width="1" height="1"/>
        <rect fill="#D6886E" x="3" y="2" width="1" height="1"/>
        <rect fill="#D6886E" x="2" y="3" width="1" height="1"/>
      </svg>
      <div class="hud-hp-track">
        <div class="hud-hp-fill" style="width:100%"></div>
      </div>
      <span class="hud-hp-text">100 / 100</span>
      <span class="hud-def-badge hidden">0% DEF</span>
    `;
    this.hpFillEl = this.hpBarPanelEl.querySelector('.hud-hp-fill') as HTMLElement;
    this.hpTextEl = this.hpBarPanelEl.querySelector('.hud-hp-text') as HTMLElement;
    this.defBadgeEl = this.hpBarPanelEl.querySelector('.hud-def-badge') as HTMLElement;
    this.coinsBadgeEl = document.createElement('span');
    this.coinsBadgeEl.className = 'hud-coins-badge';
    this.coinsBadgeEl.textContent = '50c';
    this.coinsBadgeEl.title = 'Trade Coins (used on Market Exchange [K])';
    this.hpBarPanelEl.appendChild(this.coinsBadgeEl);

    // Compact F3-only HP test buttons (hidden during normal play; visible only when F3 Debug Overlay is ON!)
    this.debugHpStripEl = document.createElement('div');
    this.debugHpStripEl.className = 'hud-debug-hp hidden';
    const dmg25 = document.createElement('button');
    dmg25.type = 'button';
    dmg25.className = 'pixel-btn hud-dbg-btn';
    dmg25.textContent = '-25 HP';
    dmg25.title = 'F3 Debug: Test taking 25 damage';
    dmg25.addEventListener('click', () => {
      dmg25.blur();
      callbacks.onDebugDamage?.(25);
    });
    const faintBtn = document.createElement('button');
    faintBtn.type = 'button';
    faintBtn.className = 'pixel-btn bld-btn-danger hud-dbg-btn';
    faintBtn.textContent = 'Test Faint';
    faintBtn.title = 'F3 Debug: Test reaching 0 HP & Dropped Travel Pack recovery';
    faintBtn.addEventListener('click', () => {
      faintBtn.blur();
      callbacks.onDebugDamage?.(999);
    });
    const raidTestBtn = document.createElement('button');
    raidTestBtn.type = 'button';
    raidTestBtn.className = 'pixel-btn hud-dbg-btn';
    raidTestBtn.textContent = 'Test Raid (5s)';
    raidTestBtn.title = 'F3 Debug: Trigger a 5-second advance raid alarm';
    raidTestBtn.addEventListener('click', () => {
      raidTestBtn.blur();
      callbacks.onDebugTriggerRaid?.();
    });
    const raidEndBtn = document.createElement('button');
    raidEndBtn.type = 'button';
    raidEndBtn.className = 'pixel-btn hud-dbg-btn';
    raidEndBtn.textContent = 'End Raid';
    raidEndBtn.title = 'F3 Debug: Clear active raid wave';
    raidEndBtn.addEventListener('click', () => {
      raidEndBtn.blur();
      callbacks.onDebugEndRaid?.();
    });
    const caravanBtn = document.createElement('button');
    caravanBtn.type = 'button';
    caravanBtn.className = 'pixel-btn hud-dbg-btn';
    caravanBtn.textContent = 'Spawn Caravan';
    caravanBtn.title = 'F3 Debug: Dispatch a Trade Caravan from a discovered city';
    caravanBtn.addEventListener('click', () => {
      caravanBtn.blur();
      callbacks.onDebugSpawnCaravan?.();
    });
    const scoutBtn = document.createElement('button');
    scoutBtn.type = 'button';
    scoutBtn.className = 'pixel-btn hud-dbg-btn';
    scoutBtn.textContent = '+City Scout';
    scoutBtn.title = 'F3 Debug: Dispatch a Military Scout from an undiscovered city to establish first contact';
    scoutBtn.addEventListener('click', () => {
      scoutBtn.blur();
      callbacks.onDebugSpawnCityScout?.();
    });
    const xpBtn = document.createElement('button');
    xpBtn.type = 'button';
    xpBtn.className = 'pixel-btn hud-dbg-btn';
    xpBtn.textContent = '+100 XP';
    xpBtn.title = 'F3 Debug: Grant 100 XP to test leveling & Skill Tree';
    xpBtn.addEventListener('click', () => {
      xpBtn.blur();
      callbacks.onDebugGrantXp?.();
    });
    const herdBtn = document.createElement('button');
    herdBtn.type = 'button';
    herdBtn.className = 'pixel-btn hud-dbg-btn';
    herdBtn.textContent = '+Herd';
    herdBtn.title = 'F3 Debug: Spawn 1 adult of every livestock species nearby';
    herdBtn.addEventListener('click', () => {
      herdBtn.blur();
      callbacks.onDebugSpawnHerd?.();
    });
    const fishBtn = document.createElement('button');
    fishBtn.type = 'button';
    fishBtn.className = 'pixel-btn hud-dbg-btn';
    fishBtn.textContent = '+Fish/Boat';
    fishBtn.title = 'F3 Debug: Grant Fishing Rod & launch a Rowboat in the nearest pond/lake';
    fishBtn.addEventListener('click', () => {
      fishBtn.blur();
      callbacks.onDebugSpawnFishing?.();
    });
    const coastBtn = document.createElement('button');
    coastBtn.type = 'button';
    coastBtn.className = 'pixel-btn hud-dbg-btn';
    coastBtn.textContent = 'Go Coast';
    coastBtn.title = 'F3 Debug: Teleport straight to the Ocean Cove beach & grant Fishing Rod';
    coastBtn.addEventListener('click', () => {
      coastBtn.blur();
      callbacks.onDebugGoCoast?.();
    });
    const sickBtn = document.createElement('button');
    sickBtn.type = 'button';
    sickBtn.className = 'pixel-btn hud-dbg-btn';
    sickBtn.textContent = '+Sickness';
    sickBtn.title = 'F3 Debug: Trigger Highland Fever on a resident & grant Poultices/Salve';
    sickBtn.addEventListener('click', () => {
      sickBtn.blur();
      callbacks.onDebugTriggerSickness?.();
    });
    const familyBtn = document.createElement('button');
    familyBtn.type = 'button';
    familyBtn.className = 'pixel-btn hud-dbg-btn';
    familyBtn.textContent = '+Family';
    familyBtn.title = 'F3 Debug: Prepare a Small House, 5♥ resident & Highland Promise Ring for marriage testing';
    familyBtn.addEventListener('click', () => {
      familyBtn.blur();
      callbacks.onDebugSpawnFamily?.();
    });
    const terraceBtn = document.createElement('button');
    terraceBtn.type = 'button';
    terraceBtn.className = 'pixel-btn hud-dbg-btn';
    terraceBtn.textContent = 'TP Terrace';
    terraceBtn.title = 'F3 Debug: Warp to the base of an Elevation Terrace ramp';
    terraceBtn.addEventListener('click', () => {
      terraceBtn.blur();
      callbacks.onDebugWarpTerrace?.();
    });
    const shrineBtn = document.createElement('button');
    shrineBtn.type = 'button';
    shrineBtn.className = 'pixel-btn hud-dbg-btn';
    shrineBtn.textContent = 'TP Shrine';
    shrineBtn.title = 'F3 Debug: Warp beside an Ancient Recipe Shrine';
    shrineBtn.addEventListener('click', () => {
      shrineBtn.blur();
      callbacks.onDebugWarpShrine?.();
    });
    const strongBtn = document.createElement('button');
    strongBtn.type = 'button';
    strongBtn.className = 'pixel-btn hud-dbg-btn';
    strongBtn.textContent = 'TP Stronghold';
    strongBtn.title = 'F3 Debug: Warp outside the Ironfang Stronghold & Warlord Boss';
    strongBtn.addEventListener('click', () => {
      strongBtn.blur();
      callbacks.onDebugWarpStronghold?.();
    });
    const briarBtn = document.createElement('button');
    briarBtn.type = 'button';
    briarBtn.className = 'pixel-btn hud-dbg-btn';
    briarBtn.textContent = 'TP Briar';
    briarBtn.title = 'F3 Debug: Warp outside Briarwood Marauder Keep';
    briarBtn.addEventListener('click', () => {
      briarBtn.blur();
      callbacks.onDebugWarpBriar?.();
    });
    const frostBtn = document.createElement('button');
    frostBtn.type = 'button';
    frostBtn.className = 'pixel-btn hud-dbg-btn';
    frostBtn.textContent = 'TP Frost';
    frostBtn.title = 'F3 Debug: Warp outside Frostpeak Raider Bastion';
    frostBtn.addEventListener('click', () => {
      frostBtn.blur();
      callbacks.onDebugWarpFrost?.();
    });
    const caveBtn = document.createElement('button');
    caveBtn.type = 'button';
    caveBtn.className = 'pixel-btn hud-dbg-btn';
    caveBtn.textContent = 'TP Cave';
    caveBtn.title = 'F3 Debug: Warp outside the nearest procedural Cave Entrance';
    caveBtn.addEventListener('click', () => {
      caveBtn.blur();
      callbacks.onDebugWarpCave?.();
    });
    const festBtn = document.createElement('button');
    festBtn.type = 'button';
    festBtn.className = 'pixel-btn hud-dbg-btn';
    festBtn.textContent = '+Festival';
    festBtn.title = 'F3 Debug: Start the current season’s Festival in town';
    festBtn.addEventListener('click', () => {
      festBtn.blur();
      callbacks.onDebugStartFestival?.();
    });
    this.debugHpStripEl.append(
      dmg25,
      faintBtn,
      xpBtn,
      raidTestBtn,
      raidEndBtn,
      caravanBtn,
      scoutBtn,
      herdBtn,
      fishBtn,
      coastBtn,
      sickBtn,
      familyBtn,
      terraceBtn,
      shrineBtn,
      strongBtn,
      briarBtn,
      frostBtn,
      caveBtn,
      festBtn,
    );
    this.hpBarPanelEl.appendChild(this.debugHpStripEl);

    // Compact RPG Level & XP Bar right beneath HP Bar
    const xpPanel = document.createElement('div');
    xpPanel.className = 'pixel-panel hud-xp-panel';
    xpPanel.style.cursor = 'pointer';
    xpPanel.title = 'Click to open Hero Skill Tree [T]';
    xpPanel.addEventListener('click', () => callbacks.onOpenSkills?.());
    xpPanel.innerHTML = `
      <span class="hud-lv-badge">Lv. 1</span>
      <div class="hud-xp-track">
        <div class="hud-xp-fill" style="width:0%"></div>
      </div>
      <span class="hud-xp-text">0 / 50 XP</span>
    `;
    this.xpPanelEl = xpPanel;
    this.xpLevelEl = xpPanel.querySelector('.hud-lv-badge') as HTMLElement;
    this.xpFillEl = xpPanel.querySelector('.hud-xp-fill') as HTMLElement;
    this.xpTextEl = xpPanel.querySelector('.hud-xp-text') as HTMLElement;

    this.mountedPillEl = document.createElement('div');
    this.mountedPillEl.className = 'pixel-panel hud-def-badge hidden';
    this.mountedPillEl.style.alignSelf = 'flex-start';
    this.mountedPillEl.style.padding = '3px 8px';

    this.familyPillEl = document.createElement('button');
    this.familyPillEl.type = 'button';
    this.familyPillEl.className = 'pixel-btn hud-family-pill hidden';
    this.familyPillEl.title = 'Open Town & Family Panel [V]';
    this.familyPillEl.addEventListener('click', () => {
      this.familyPillEl.blur();
      callbacks.onOpenTownBoard?.();
    });

    this.festivalPillEl = document.createElement('button');
    this.festivalPillEl.type = 'button';
    this.festivalPillEl.className = 'pixel-btn hud-festival-pill hidden';
    this.festivalPillEl.title = 'Visit Active Seasonal Festival in Town';
    this.festivalPillEl.addEventListener('click', () => {
      this.festivalPillEl.blur();
      callbacks.onOpenFestival?.();
    });

    this.healthAlertPillEl = document.createElement('button');
    this.healthAlertPillEl.type = 'button';
    this.healthAlertPillEl.className = 'pixel-btn hud-health-alert-pill hidden';
    this.healthAlertPillEl.addEventListener('click', () => {
      this.healthAlertPillEl.blur();
      callbacks.onOpenTownBoard?.();
    });

    topLeftStack.append(
      titlePanel,
      this.hpBarPanelEl,
      xpPanel,
      this.mountedPillEl,
      this.familyPillEl,
      this.festivalPillEl,
      this.healthAlertPillEl,
    );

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
      (() => {
        const g = makeGroup<TimePreset | 'auto'>(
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
        );
        this.speedButton = document.createElement('button');
        this.speedButton.className = 'pixel-btn active';
        this.speedButton.type = 'button';
        this.speedButton.textContent = '1×';
        this.speedButton.title = 'Cycle day/night speed (1× / 4× / 16×)';
        this.speedButton.addEventListener('click', () => {
          this.speedButton.blur();
          callbacks.onCycleSpeed();
        });
        g.querySelector('.btn-strip')?.appendChild(this.speedButton);
        return g;
      })(),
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

    // Top-Center Advance-Alarm & Active Raid Banner (hidden during normal peace!)
    this.raidBannerEl = document.createElement('div');
    this.raidBannerEl.className = 'pixel-panel raid-banner hidden';
    const raidTextWrap = document.createElement('div');
    raidTextWrap.className = 'raid-banner-text';
    this.raidBannerTitleEl = document.createElement('div');
    this.raidBannerTitleEl.className = 'raid-banner-title';
    this.raidBannerSubEl = document.createElement('div');
    this.raidBannerSubEl.className = 'raid-banner-sub';
    this.raidBannerTrackEl = document.createElement('div');
    this.raidBannerTrackEl.className = 'raid-banner-track hidden';
    this.raidBannerFillEl = document.createElement('div');
    this.raidBannerFillEl.className = 'raid-banner-fill';
    this.raidBannerTrackEl.appendChild(this.raidBannerFillEl);
    raidTextWrap.append(this.raidBannerTitleEl, this.raidBannerSubEl, this.raidBannerTrackEl);

    this.raidStartNowBtn = document.createElement('button');
    this.raidStartNowBtn.type = 'button';
    this.raidStartNowBtn.className = 'pixel-btn bld-btn-danger raid-start-btn hidden';
    this.raidStartNowBtn.textContent = 'Start Now';
    this.raidStartNowBtn.addEventListener('click', () => {
      this.raidStartNowBtn.blur();
      callbacks.onStartRaidNow?.();
    });
    this.raidBannerEl.append(raidTextWrap, this.raidStartNowBtn);

    topRow.append(topLeftStack, this.raidBannerEl, envPanel);

    // Bottom Row: Controls & Live Readout
    const bottomRow = document.createElement('div');
    bottomRow.className = 'hud-row hud-row-bottom';

    const controlsPanel = document.createElement('div');
    controlsPanel.className = 'pixel-panel controls-card';
    controlsPanel.innerHTML = `
      <span><span class="keycap">WASD</span> Move</span>
      <span><span class="keycap">LMB</span> Use/Attack</span>
      <span><span class="keycap">RMB</span> Parry</span>
      <span><span class="keycap">Space</span> Dodge</span>
      <span><span class="keycap">E</span> Interact</span>
      <span><span class="keycap">1-9</span> Quickbar</span>
      <span><span class="keycap">I</span> Pack</span>
      <span><span class="keycap">B</span> Build</span>
      <span><span class="keycap">V</span> Town</span>
      <span><span class="keycap">K</span> Market</span>
      <span><span class="keycap">M</span> Map</span>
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

  setActiveTime(mode: TimePreset | 'auto', daySpeed?: DaySpeed): void {
    for (const [k, btn] of this.timeButtons) {
      btn.classList.toggle('active', k === mode);
    }
    if (daySpeed !== undefined && this.speedButton) {
      this.speedButton.textContent = `${daySpeed}×`;
      this.speedButton.classList.toggle('active', mode === 'auto');
    }
  }

  setActiveWeather(weather: WeatherKind): void {
    for (const [k, btn] of this.weatherButtons) {
      btn.classList.toggle('active', k === weather);
    }
  }

  private refreshSubtitle(): void {
    const loc =
      this.locationLabel === 'Forest Camp' && this.settlementTierLabel
        ? this.settlementTierLabel
        : this.locationLabel;
    this.subtitleEl.textContent = `${loc} · ${this.biomeLabel} · ${this.lastW}×${this.lastH}`;
  }

  setBiomeLabel(name: string): void {
    if (this.biomeLabel === name) return;
    this.biomeLabel = name;
    this.refreshSubtitle();
  }

  setLocation(name: string): void {
    this.locationLabel = name;
    this.refreshSubtitle();
  }

  setSettlementTier(tierName: string): void {
    this.settlementTierLabel = tierName;
    this.refreshSubtitle();
  }

  setActiveZoom(tier: ZoomTier, viewW?: number, viewH?: number): void {
    for (const [k, btn] of this.zoomButtons) {
      btn.classList.toggle('active', k === tier);
    }
    this.lastW = viewW ?? (tier === 'closeup' ? 480 : tier === 'standard' ? 640 : 960);
    this.lastH = viewH ?? (tier === 'closeup' ? 270 : tier === 'standard' ? 360 : 540);
    this.refreshSubtitle();
  }

  setDebugVisible(visible: boolean): void {
    this.debugHpStripEl.classList.toggle('hidden', !visible);
  }

  updateHealth(hp: number, maxHp: number, defensePct = 0): void {
    const clampedMax = Math.max(1, maxHp);
    const clampedHp = Math.max(0, Math.min(clampedMax, hp));
    const pct = Math.round((clampedHp / clampedMax) * 100);
    this.hpFillEl.style.width = `${pct}%`;
    this.hpTextEl.textContent = `${clampedHp} / ${clampedMax}`;
    this.hpBarPanelEl.classList.toggle('low-hp', pct <= 25 && clampedHp > 0);
    if (defensePct > 0) {
      this.defBadgeEl.textContent = `${defensePct}% DEF`;
      this.defBadgeEl.classList.remove('hidden');
    } else {
      this.defBadgeEl.classList.add('hidden');
    }
  }

  updateCoins(coins: number): void {
    this.coinsBadgeEl.textContent = `${Math.max(0, Math.floor(coins))}c`;
  }

  updateProgression(level: number, xp: number, xpToNext: number, skillPoints: number): void {
    const pct = Math.max(0, Math.min(100, Math.round((xp / Math.max(1, xpToNext)) * 100)));
    this.xpLevelEl.textContent = `Lv. ${level}`;
    this.xpFillEl.style.width = `${pct}%`;
    this.xpTextEl.textContent =
      skillPoints > 0 ? `${xp}/${xpToNext} XP · ${skillPoints} SP [T]` : `${xp} / ${xpToNext} XP`;
    this.xpPanelEl.classList.toggle('has-sp', skillPoints > 0);
  }

  updateMountedStatus(label: string | null, isBoat = false): void {
    if (label) {
      this.mountedPillEl.textContent = isBoat ? `Rowing ${label} [Q Disembark]` : `Riding ${label} [Q Dismount]`;
      this.mountedPillEl.classList.remove('hidden');
    } else {
      this.mountedPillEl.classList.add('hidden');
    }
  }

  updateFamilyStatus(spouseName: string | null, following: boolean, blessingSec: number): void {
    if (!spouseName && blessingSec <= 0) {
      this.familyPillEl.classList.add('hidden');
      return;
    }
    this.familyPillEl.classList.remove('hidden');
    const parts: string[] = [];
    if (spouseName) parts.push(`♥ ${spouseName}${following ? ' (Following)' : ''}`);
    if (blessingSec > 0) {
      const m = Math.floor(blessingSec / 60);
      const s = Math.floor(blessingSec % 60);
      parts.push(`Hearth Blessing ${m}:${String(s).padStart(2, '0')}`);
    }
    const nextText = parts.join(' · ');
    if (this.familyPillEl.textContent !== nextText) {
      this.familyPillEl.textContent = nextText;
    }
    this.familyPillEl.classList.toggle('blessed', blessingSec > 0);
  }

  updateFestivalStatus(name: string | null, timeRemainingSec: number): void {
    if (!name || timeRemainingSec <= 0) {
      this.festivalPillEl.classList.add('hidden');
      return;
    }
    this.festivalPillEl.classList.remove('hidden');
    const mins = Math.floor(Math.ceil(timeRemainingSec) / 60);
    const secs = Math.ceil(timeRemainingSec) % 60;
    const text = `✦ ${name} · ${mins}:${String(secs).padStart(2, '0')}`;
    if (this.festivalPillEl.textContent !== text) {
      this.festivalPillEl.textContent = text;
    }
  }

  updateVillageHealthAlert(sickCount: number, criticalCount: number): void {
    if (sickCount <= 0) {
      this.healthAlertPillEl.classList.add('hidden');
      return;
    }
    this.healthAlertPillEl.classList.remove('hidden');
    this.healthAlertPillEl.classList.toggle('critical', criticalCount > 0);
    const nextAlert = `⚕ ${sickCount} Sick/Wounded${criticalCount > 0 ? ' (Critical!)' : ''} · Open Town [V]`;
    if (this.healthAlertPillEl.textContent !== nextAlert) {
      this.healthAlertPillEl.textContent = nextAlert;
    }
  }

  updateRaidBanner(snap: RaidHudSnapshot): void {
    if (snap.phase === 'warning') {
      const secs = Math.ceil(snap.warningTimerSec);
      const mins = Math.floor(secs / 60);
      const rem = secs % 60;
      const clock = `${mins}:${String(rem).padStart(2, '0')}`;
      this.raidBannerEl.className = 'pixel-panel raid-banner warning';
      this.raidBannerTitleEl.textContent = `⚠ RAID ALARM · ${snap.factionLabel} (${snap.approachLabel})`;
      this.raidBannerSubEl.textContent = `Wave ${snap.waveNumber} arriving in ${clock} · Prepare walls, gates & guards!`;
      this.raidBannerTrackEl.classList.add('hidden');
      this.raidStartNowBtn.classList.remove('hidden');
      return;
    }
    if (snap.phase === 'active') {
      const pct = Math.round((snap.remainingRaiders / Math.max(1, snap.totalWaveRaiders)) * 100);
      this.raidBannerEl.className = 'pixel-panel raid-banner active';
      this.raidBannerTitleEl.textContent = `⚔ RAID IN PROGRESS · Wave ${snap.waveNumber} (${snap.factionLabel})`;
      this.raidBannerSubEl.textContent = `${snap.remainingRaiders} / ${snap.totalWaveRaiders} Raiders Left · Defend Town & Chests!`;
      this.raidBannerTrackEl.classList.remove('hidden');
      this.raidBannerFillEl.style.width = `${pct}%`;
      this.raidStartNowBtn.classList.add('hidden');
      return;
    }
    if (snap.resultFlash === 'victory') {
      this.raidBannerEl.className = 'pixel-panel raid-banner victory';
      this.raidBannerTitleEl.textContent = snap.resultLabel;
      this.raidBannerSubEl.textContent = `Total Raids Repelled: ${snap.raidsDefended}`;
      this.raidBannerTrackEl.classList.add('hidden');
      this.raidStartNowBtn.classList.add('hidden');
      return;
    }
    if (snap.resultFlash === 'ended') {
      this.raidBannerEl.className = 'pixel-panel raid-banner warning';
      this.raidBannerTitleEl.textContent = snap.resultLabel;
      this.raidBannerSubEl.textContent = 'Check your walls, gates & buildings with your Hammer.';
      this.raidBannerTrackEl.classList.add('hidden');
      this.raidStartNowBtn.classList.add('hidden');
      return;
    }
    this.raidBannerEl.className = 'pixel-panel raid-banner hidden';
  }

  updateStatus(
    timeStr: string,
    tx: number,
    ty: number,
    z: number,
    facing: string,
    animState: string,
    isNight = false,
  ): void {
    const icon = isNight ? '☾' : '☀';
    this.clockEl.innerHTML = `${icon} <strong>${timeStr}</strong>`;
    this.posEl.innerHTML = `Tile <strong>${tx.toFixed(1)}, ${ty.toFixed(1)}</strong> · Elev <strong>${z.toFixed(1)}</strong> · <strong>${facing}</strong> · <strong>${animState}</strong>`;
  }
}
