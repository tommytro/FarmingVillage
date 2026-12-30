import type { FacingDir } from '../art/playerSprites';
import type { CameraBounds } from '../engine/camera';
import { screenToTile, tileToScreen } from '../engine/iso';
import type { Season } from '../engine/palette';
import { BUILDING_DEFS, isDefenseBuilding, type BuildingManager } from '../sim/buildings';
import type { DiplomacyManager } from '../sim/diplomacy';
import { ENEMY_DEFS, type EnemyManager } from '../sim/enemies';
import { getCropStage, type FarmManager } from '../sim/farming';
import type { FishingManager } from '../sim/fishing';
import { LIVESTOCK_DEFS, type LivestockManager } from '../sim/livestock';
import type { DroppedPackRecord } from '../sim/playerStats';
import type { RaidManager } from '../sim/raids';
import {
  isBanditLootChestId,
  getTownBoundaryRadius,
  TOWN_CENTER_TX,
  TOWN_CENTER_TY,
  type StorageManager,
} from '../sim/storage';
import { isPlayerSpouseId } from '../sim/family';
import { VILLAGER_TRAITS, type VillagerManager } from '../sim/villagers';
import type { ExplorationManager } from '../sim/exploration';
import type { FestivalManager } from '../sim/festivals';
import {
  BIOME_DEFS,
  sampleBiomeAt,
  sampleProceduralWaterAt,
  type ElevationTerraceSpec,
  type FortressOutlineSpec,
  type WaterBodySpec,
} from '../sim/worldGen';
import {
  type CustomMapPin,
  type PoiCategory,
  type WorldMapState,
  type WorldPoiDef,
} from '../sim/worldMapState';
import type { GroundKind } from '../world/worldMap';

export interface MapSnapshot {
  season: Season;
  bounds: CameraBounds;
  pondTile: { tx: number; ty: number };
  waterBodies: readonly WaterBodySpec[];
  seedHash: number;
  worldSeed: string;
  centerTx?: number;
  centerTy?: number;
  mapWidth?: number;
  terraces?: readonly ElevationTerraceSpec[];
  exploration?: ExplorationManager;
  festivals?: FestivalManager;
  fortressOutlines: readonly FortressOutlineSpec[];
  sampleGroundAtWorld: (wx: number, wy: number) => GroundKind;
  trees: Array<{ tx: number; ty: number; isYoung: boolean }>;
  playerTx: number;
  playerTy: number;
  playerFacing: FacingDir;
  activeScene: 'overworld' | 'interior' | 'cave';
  locationLabel: string;
  buildings: BuildingManager;
  farm: FarmManager;
  storage: StorageManager;
  villagers: VillagerManager;
  droppedPacks: readonly DroppedPackRecord[];
  raids?: RaidManager;
  enemies?: EnemyManager;
  diplomacy?: DiplomacyManager;
  livestock?: LivestockManager;
  fishing?: FishingManager;
}

export interface MapUiCallbacks {
  onToggleOpen: (open: boolean) => void;
  getSnapshot: () => MapSnapshot;
  onToast: (message: string) => void;
  onFastTravelWaystone?: (waystoneId: string) => void;
}

interface HitTarget {
  x: number;
  y: number;
  radius: number;
  title: string;
  detail: string;
  waystoneId?: string;
}

const POI_COLORS: Record<PoiCategory, string> = {
  settlement: '#72A44C',
  landmark: '#528C94',
  danger: '#C24A44',
  resource: '#9E9C8E',
  wildlife: '#EAB444',
  cave: '#92C8C8',
  city: '#4678A8',
  shrine: '#92C8C8',
  waystone: '#4678A8',
};

const POI_BADGE_LABELS: Record<PoiCategory, string> = {
  settlement: 'Camp',
  landmark: 'Landmark',
  danger: 'Bandits',
  resource: 'Ore',
  wildlife: 'Wilds',
  cave: 'Cave',
  city: 'City',
  shrine: 'Shrine',
  waystone: 'Waystone',
};

/**
 * Charming Clear-Sky Highland 40 Interactive World Map Modal (`M` key or HUD `Map [M]` button).
 * Uses screen-aligned 2:1 isometric projection (W = Up, D = Right, S = Down, A = Left)
 * with Exploration Fog of War, live discovered POIs, Town Boundary ring, buildings,
 * farms, chests, Dropped Travel Packs, and clickable Custom Waypoint Pins!
 */
export class MapUi {
  isOpen = false;

  private readonly mapState: WorldMapState;
  private readonly callbacks: MapUiCallbacks;

  private readonly backdropEl: HTMLElement;
  private readonly metaEl: HTMLElement;
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tooltipEl: HTMLElement;
  private readonly poiListEl: HTMLElement;
  private readonly townToggleBtn: HTMLButtonElement;
  private readonly clearPinsBtn: HTMLButtonElement;

  private showTownRing = true;
  private hitTargets: HitTarget[] = [];
  private lastBounds: CameraBounds = { minX: -740, maxX: 740, minY: 290, maxY: 1050 };

  private readonly canvasW = 540;
  private readonly canvasH = 310;

  constructor(root: HTMLElement, mapState: WorldMapState, callbacks: MapUiCallbacks) {
    this.mapState = mapState;
    this.callbacks = callbacks;

    this.backdropEl = document.createElement('div');
    this.backdropEl.className = 'inv-modal-backdrop hidden';
    this.backdropEl.addEventListener('click', (e) => {
      if (e.target === this.backdropEl) this.setOpen(false);
    });

    const card = document.createElement('div');
    card.className = 'pixel-panel map-modal-card';

    // Header
    const header = document.createElement('div');
    header.className = 'inv-modal-header';
    const titleWrap = document.createElement('div');
    titleWrap.innerHTML = `<div class="inv-modal-title">Highland World Map</div>`;
    this.metaEl = document.createElement('div');
    this.metaEl.className = 'inv-capacity-badge';
    titleWrap.appendChild(this.metaEl);

    const headerActions = document.createElement('div');
    headerActions.className = 'map-header-actions';

    this.townToggleBtn = document.createElement('button');
    this.townToggleBtn.type = 'button';
    this.townToggleBtn.className = 'pixel-btn active';
    this.townToggleBtn.textContent = 'Town Ring';
    this.townToggleBtn.addEventListener('click', () => {
      this.showTownRing = !this.showTownRing;
      this.townToggleBtn.classList.toggle('active', this.showTownRing);
      this.render();
    });

    this.clearPinsBtn = document.createElement('button');
    this.clearPinsBtn.type = 'button';
    this.clearPinsBtn.className = 'pixel-btn';
    this.clearPinsBtn.textContent = 'Clear Pins';
    this.clearPinsBtn.addEventListener('click', () => {
      if (this.mapState.getCustomPins().length === 0) return;
      this.mapState.clearAllPins();
      this.callbacks.onToast('Cleared all custom map waypoint pins.');
      this.render();
    });

    const closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'pixel-btn';
    closeBtn.textContent = 'Close [M / Esc]';
    closeBtn.addEventListener('click', () => this.setOpen(false));

    headerActions.append(this.townToggleBtn, this.clearPinsBtn, closeBtn);
    header.append(titleWrap, headerActions);

    // Body: Map Canvas (Left) + Discovered POIs & Legend (Right)
    const body = document.createElement('div');
    body.className = 'map-body-grid';

    const canvasWrap = document.createElement('div');
    canvasWrap.className = 'map-canvas-wrap';

    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvasW;
    this.canvas.height = this.canvasH;
    this.canvas.className = 'map-canvas';
    const ctx = this.canvas.getContext('2d');
    if (!ctx) throw new Error('Map 2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;

    this.tooltipEl = document.createElement('div');
    this.tooltipEl.className = 'map-tooltip';
    this.tooltipEl.textContent = 'Left-click map to place/remove a Waypoint Pin · Right-click to remove pin · Hover markers to inspect';

    canvasWrap.append(this.canvas, this.tooltipEl);

    // Side Panel: Legend + Discovered POIs
    const sideCol = document.createElement('div');
    sideCol.className = 'map-side-col';

    const legend = document.createElement('div');
    legend.className = 'map-legend-box';
    legend.innerHTML = `
      <div class="inv-section-label">Map Key</div>
      <div class="map-legend-grid">
        <span><i class="map-dot dot-hero"></i> You</span>
        <span><i class="map-dot dot-family"></i> Family</span>
        <span><i class="map-dot dot-villager"></i> Villager</span>
        <span><i class="map-dot dot-bld"></i> Building</span>
        <span><i class="map-dot dot-chest"></i> Chest</span>
        <span><i class="map-dot dot-farm"></i> Farmland</span>
        <span><i class="map-dot dot-pin"></i> Custom Pin</span>
        <span><i class="map-dot dot-danger"></i> Bandits</span>
        <span><i class="map-dot dot-cave"></i> Cave</span>
        <span><i class="map-dot dot-city"></i> City</span>
        <span><i class="map-dot" style="background:#92C8C8;border:1px solid #F5F2E0"></i> Shrine</span>
        <span><i class="map-dot" style="background:#4678A8;border:1px solid #92C8C8"></i> Waystone</span>
      </div>
    `;

    const poiHeader = document.createElement('div');
    poiHeader.className = 'inv-section-label';
    poiHeader.textContent = 'Discovered Landmarks';

    this.poiListEl = document.createElement('div');
    this.poiListEl.className = 'map-poi-list';

    sideCol.append(legend, poiHeader, this.poiListEl);
    body.append(canvasWrap, sideCol);

    card.append(header, body);
    this.backdropEl.appendChild(card);
    root.appendChild(this.backdropEl);

    // Mouse Hover & Pin Click Interactions
    this.canvas.addEventListener('mousemove', (e) => this.handlePointerMove(e));
    this.canvas.addEventListener('mouseleave', () => {
      this.tooltipEl.textContent =
        'Left-click map to place/remove a Waypoint Pin · Right-click to remove pin · Hover markers to inspect';
    });
    this.canvas.addEventListener('click', (e) => this.handleLeftClick(e));
    this.canvas.addEventListener('contextmenu', (e) => {
      e.preventDefault();
      this.handleRightClick(e);
    });
  }

  toggle(): void {
    this.setOpen(!this.isOpen);
  }

  setOpen(open: boolean): void {
    if (this.isOpen === open) return;
    this.isOpen = open;
    this.backdropEl.classList.toggle('hidden', !open);
    if (open) this.render();
    this.callbacks.onToggleOpen(open);
  }

  private worldToCanvas(wx: number, wy: number): { x: number; y: number } {
    const b = this.lastBounds;
    const spanX = Math.max(1, b.maxX - b.minX);
    const spanY = Math.max(1, b.maxY - b.minY);
    return {
      x: ((wx - b.minX) / spanX) * this.canvasW,
      y: ((wy - b.minY) / spanY) * this.canvasH,
    };
  }

  private canvasToTile(cx: number, cy: number): { tx: number; ty: number } {
    const b = this.lastBounds;
    const wx = b.minX + (cx / this.canvasW) * (b.maxX - b.minX);
    const wy = b.minY + (cy / this.canvasH) * (b.maxY - b.minY);
    const t = screenToTile(wx, wy, 0);
    return { tx: t.x, ty: t.y };
  }

  private getCanvasCoords(ev: MouseEvent): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: ((ev.clientX - rect.left) / Math.max(1, rect.width)) * this.canvasW,
      y: ((ev.clientY - rect.top) / Math.max(1, rect.height)) * this.canvasH,
    };
  }

  private handlePointerMove(ev: MouseEvent): void {
    const pt = this.getCanvasCoords(ev);
    let best: HitTarget | null = null;
    let bestDist = Infinity;
    for (const t of this.hitTargets) {
      const d = Math.hypot(pt.x - t.x, pt.y - t.y);
      if (d <= t.radius && d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    if (best) {
      this.tooltipEl.innerHTML = `<strong>${best.title}</strong> · ${best.detail}`;
    } else {
      const tile = this.canvasToTile(pt.x, pt.y);
      const seen = this.mapState.isTileRevealed(tile.tx, tile.ty);
      this.tooltipEl.textContent = seen
        ? `Tile ${Math.floor(tile.tx)}, ${Math.floor(tile.ty)} · Left-click to place Waypoint Pin`
        : `Unexplored Wilds (Tile ${Math.floor(tile.tx)}, ${Math.floor(tile.ty)}) · Left-click to mark Waypoint Pin`;
    }
  }

  private handleLeftClick(ev: MouseEvent): void {
    const pt = this.getCanvasCoords(ev);
    if (this.callbacks.onFastTravelWaystone) {
      let bestWs: HitTarget | null = null;
      let bestDist = Infinity;
      for (const t of this.hitTargets) {
        if (!t.waystoneId) continue;
        const d = Math.hypot(pt.x - t.x, pt.y - t.y);
        if (d <= t.radius + 3 && d < bestDist) {
          bestDist = d;
          bestWs = t;
        }
      }
      if (bestWs?.waystoneId) {
        this.callbacks.onFastTravelWaystone(bestWs.waystoneId);
        return;
      }
    }
    const tile = this.canvasToTile(pt.x, pt.y);
    const res = this.mapState.toggleOrAddPin(tile.tx, tile.ty);
    if (res.action === 'added' && res.pin) {
      this.callbacks.onToast(`Placed ${res.pin.label} at Tile ${Math.floor(res.pin.tx)}, ${Math.floor(res.pin.ty)}.`);
    } else if (res.action === 'removed' && res.pin) {
      this.callbacks.onToast(`Removed ${res.pin.label}.`);
    } else {
      this.callbacks.onToast('Maximum 12 custom pins reached — click an existing pin or Clear Pins.');
    }
    this.render();
  }

  private handleRightClick(ev: MouseEvent): void {
    const pt = this.getCanvasCoords(ev);
    const tile = this.canvasToTile(pt.x, pt.y);
    const removed = this.mapState.removePinNear(tile.tx, tile.ty, 2.4);
    if (removed) {
      this.callbacks.onToast(`Removed ${removed.label}.`);
      this.render();
    }
  }

  render(): void {
    const snap = this.callbacks.getSnapshot();
    this.lastBounds = snap.bounds;
    const ctx = this.ctx;
    this.hitTargets = [];

    const exploredPct = this.mapState.getExploredPercent();
    const allPois = this.mapState.getPois();
    const discoveredList = this.mapState.getDiscoveredPois();
    const pinCount = this.mapState.getCustomPins().length;
    this.metaEl.textContent = `Seed: ${snap.worldSeed} · Explored ${exploredPct}% · Landmarks ${discoveredList.length}/${allPois.length} · Pins ${pinCount} · ${snap.locationLabel}`;
    this.clearPinsBtn.disabled = pinCount === 0;

    // 1. Paint Crisp 2x2 Cartographic Terrain + Procedural Ponds/Lakes + Exploration Fog of War
    const step = 3;
    const isWinter = snap.season === 'winter';
    const isAutumn = snap.season === 'autumn';
    const isSpring = snap.season === 'spring';

    const groundColors: Record<GroundKind, string> = {
      grass: isWinter ? '#C8D6DF' : isAutumn ? '#9E9648' : isSpring ? '#7AB052' : '#72A44C',
      moss: isWinter ? '#8EA4B4' : isAutumn ? '#6E6636' : '#3E6A3A',
      dirt: isWinter ? '#AAB2B8' : '#B4A078',
      stones: isWinter ? '#B8C2C8' : '#9E9C8E',
    };

    for (let cy = 0; cy < this.canvasH; cy += step) {
      const wy = snap.bounds.minY + ((cy + step * 0.5) / this.canvasH) * (snap.bounds.maxY - snap.bounds.minY);
      for (let cx = 0; cx < this.canvasW; cx += step) {
        const wx = snap.bounds.minX + ((cx + step * 0.5) / this.canvasW) * (snap.bounds.maxX - snap.bounds.minX);
        const tile = screenToTile(wx, wy, 0);
        if (!this.mapState.isTileRevealed(tile.x, tile.y)) {
          // Highland cartographic parchment-slate fog with subtle woven grid dither
          const checker = (((cx / step) | 0) + ((cy / step) | 0)) % 2 === 0;
          ctx.fillStyle = checker ? '#262422' : '#2C2A27';
          ctx.fillRect(cx, cy, step, step);
          continue;
        }
        // Render exact organic shape of every Pond, Highland Lake & Ocean Coastline inside revealed region!
        const ws = sampleProceduralWaterAt(
          snap.waterBodies,
          tile.x,
          tile.y,
          snap.seedHash,
          snap.centerTx ?? 90,
          snap.centerTy ?? 90,
        );
        if (ws.inWater) {
          if (ws.body?.kind === 'ocean') {
            ctx.fillStyle = isWinter
              ? ws.depth < 0.22
                ? '#BFD4E0'
                : '#234464'
              : ws.depth > 0.55
                ? '#2A4C72'
                : ws.depth > 0.14
                  ? '#3D7583'
                  : '#92C8C8';
          } else {
            ctx.fillStyle = isWinter ? '#BFD4E0' : ws.depth > 0.5 ? '#356878' : '#528C94';
          }
        } else if (ws.inShore) {
          ctx.fillStyle = ws.body?.kind === 'ocean' ? (isWinter ? '#C0C8CE' : '#D8CCA4') : isWinter ? '#AEB8BE' : '#8E8C7E';
        } else {
          const gKind = snap.sampleGroundAtWorld(wx, wy);
          if (gKind === 'grass' && !isWinter && !isAutumn) {
            const biome = sampleBiomeAt(
              snap.seedHash,
              snap.centerTx ?? 90,
              snap.centerTy ?? 90,
              snap.mapWidth ?? 180,
              tile.x,
              tile.y,
            );
            ctx.fillStyle = biome === 'highland_meadow' ? groundColors.grass : BIOME_DEFS[biome].mapHex;
          } else {
            ctx.fillStyle = groundColors[gKind];
          }
        }
        ctx.fillRect(cx, cy, step, step);
      }
    }

    // 2. Revealed Forest Canopy Dots (live: clears when trees are chopped, grows when saplings mature!)
    for (const tr of snap.trees) {
      if (!this.mapState.isTileRevealed(tr.tx, tr.ty)) continue;
      const scr = tileToScreen(tr.tx, tr.ty, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      ctx.fillStyle = isWinter
        ? '#647C8C'
        : isAutumn
          ? tr.isYoung
            ? '#B87834'
            : '#8E5228'
          : tr.isYoung
            ? '#4E7B3C'
            : '#224030';
      const r = tr.isYoung ? 2 : 3;
      ctx.fillRect(Math.round(pt.x - r), Math.round(pt.y - r), r * 2, r * 2);
    }

    // 3. Live Tilled Farmland Beds
    for (const plot of snap.farm.getAllPlots()) {
      if (!this.mapState.isTileRevealed(plot.tileTx + 0.5, plot.tileTy + 0.5)) continue;
      const scr = tileToScreen(plot.tileTx + 0.5, plot.tileTy + 0.5, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      ctx.fillStyle = plot.wateredTimer > 0 ? '#463226' : '#7E644C';
      ctx.fillRect(Math.round(pt.x - 3), Math.round(pt.y - 2), 6, 4);
      if (plot.cropId) {
        const stage = getCropStage(plot);
        ctx.fillStyle = stage >= 3 ? '#F6D878' : '#98C462';
        ctx.fillRect(Math.round(pt.x - 1), Math.round(pt.y - 1), 2, 2);
      }
    }

    // 4. Optional Town Boundary Ring (shows exact radius for Town-Boundary Storage Pulling!)
    if (this.showTownRing) {
      const rTiles = getTownBoundaryRadius();
      const cScr = tileToScreen(TOWN_CENTER_TX, TOWN_CENTER_TY, 0);
      const eScr = tileToScreen(TOWN_CENTER_TX + rTiles, TOWN_CENTER_TY - rTiles, 0);
      const sScr = tileToScreen(TOWN_CENTER_TX + rTiles, TOWN_CENTER_TY + rTiles, 0);
      const cPt = this.worldToCanvas(cScr.x, cScr.y);
      const rx = Math.abs(this.worldToCanvas(eScr.x, eScr.y).x - cPt.x) * 0.72;
      const ry = Math.abs(this.worldToCanvas(sScr.x, sScr.y).y - cPt.y) * 0.72;
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = 'rgba(246, 216, 120, 0.75)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.ellipse(cPt.x, cPt.y, rx, ry, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // 5b-2. Elevation Terrace contours & Attuned Fast-Travel Waystone markers
    if (snap.terraces) {
      for (const tr of snap.terraces) {
        const tMidTx = (tr.minTx + tr.maxTx) * 0.5;
        const tMidTy = (tr.minTy + tr.maxTy) * 0.5;
        if (!this.mapState.isTileRevealed(tMidTx, tMidTy)) continue;
        const p1 = this.worldToCanvas(tileToScreen(tr.minTx, tr.minTy, 0).x, tileToScreen(tr.minTx, tr.minTy, 0).y);
        const p2 = this.worldToCanvas(tileToScreen(tr.maxTx, tr.minTy, 0).x, tileToScreen(tr.maxTx, tr.minTy, 0).y);
        const p3 = this.worldToCanvas(tileToScreen(tr.maxTx, tr.maxTy, 0).x, tileToScreen(tr.maxTx, tr.maxTy, 0).y);
        const p4 = this.worldToCanvas(tileToScreen(tr.minTx, tr.maxTy, 0).x, tileToScreen(tr.minTx, tr.maxTy, 0).y);
        ctx.save();
        ctx.fillStyle = 'rgba(207, 203, 182, 0.25)';
        ctx.strokeStyle = '#6E706C';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.lineTo(p4.x, p4.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    if (snap.exploration) {
      for (const poi of allPois) {
        if (poi.category !== 'waystone' || !this.mapState.isTileRevealed(poi.tx, poi.ty)) continue;
        const wsId = poi.id.replace(/^poi-/, '');
        const attuned = snap.exploration.isWaystoneAttuned(wsId);
        const scr = tileToScreen(poi.tx, poi.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.save();
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 7);
        ctx.lineTo(x - 6, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = attuned ? '#92C8C8' : '#6E706C';
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 4, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 4, y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        this.hitTargets.push({
          x,
          y,
          radius: 10,
          title: attuned ? `✦ ${poi.name} (Attuned)` : poi.name,
          detail: attuned ? 'Click to Fast Travel here!' : 'Dormant — visit and press [E] to attune.',
          waystoneId: attuned ? wsId : undefined,
        });
      }
      for (const inst of snap.buildings.getAll()) {
        if (inst.defId !== 'waystone' || inst.state !== 'active') continue;
        const scr = tileToScreen(inst.tx, inst.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.fillStyle = '#1E2024';
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = '#92C8C8';
        ctx.fillRect(x - 3, y - 3, 6, 6);
        this.hitTargets.push({
          x,
          y,
          radius: 11,
          title: `✦ Village Waystone (Attuned)`,
          detail: 'Click to Fast Travel back to your Village!',
          waystoneId: inst.id,
        });
      }
    }

    // 5. Buildings & Staked Plans
    for (const inst of snap.buildings.getAll()) {
      const def = BUILDING_DEFS[inst.defId];
      const tier = snap.buildings.getCurrentTierDef(inst);
      const centerTx = def.placeableOnGrid ? inst.tx + tier.footprintTiles.w / 2 : inst.tx;
      const centerTy = def.placeableOnGrid ? inst.ty + tier.footprintTiles.h / 2 : inst.ty;
      const scr = tileToScreen(centerTx, centerTy, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      const x = Math.round(pt.x);
      const y = Math.round(pt.y);

      const hp = snap.buildings.getBuildingHp(inst);
      const maxHp = snap.buildings.getBuildingMaxHp(inst);
      const isDef = isDefenseBuilding(inst.defId);
      const isActiveFort =
        inst.defId === 'watchtower' || inst.defId === 'ballista_tower' || inst.defId === 'guard_post';
      const isInfirmary = inst.defId === 'infirmary';
      const isCivic = inst.defId === 'blacksmith_forge' || inst.defId === 'granary';
      const isDock = inst.defId === 'lake_dock';
      const isRoad = inst.defId === 'paved_road';
      const isDamaged = inst.state === 'damaged' || hp < maxHp;
      if (isRoad && inst.state === 'active' && inst.tier >= 1) {
        ctx.fillStyle = '#9E9C8E';
        ctx.fillRect(x - 2, y - 2, 4, 4);
        continue;
      }
      ctx.fillStyle = '#1E2024';
      ctx.fillRect(x - 5, y - 5, 10, 10);
      ctx.fillStyle = isDamaged
        ? '#C24A44'
        : isInfirmary
          ? '#72A44C'
          : isDock
            ? '#528C94'
            : isCivic
              ? '#EAB444'
              : isActiveFort
                ? '#4678A8'
                : isDef
                  ? '#9E9C8E'
                  : inst.state === 'active'
                    ? '#D6886E'
                    : '#EAB444';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      if (isInfirmary && !isDamaged) {
        ctx.fillStyle = '#F5F2E0';
        ctx.fillRect(x - 1, y - 3, 2, 6);
        ctx.fillRect(x - 3, y - 1, 6, 2);
      } else {
        ctx.fillStyle = isDock ? '#92C8C8' : isCivic ? '#3A2522' : isActiveFort ? '#F5F2E0' : isDef ? '#5C3C32' : '#F5F2E0';
        ctx.fillRect(x - 2, y - 2, 4, 3);
      }

      const triageInfo = isInfirmary && inst.tier >= 1 ? ` · T${inst.tier} (${inst.tier >= 2 ? 4 : 2} Triage Beds)` : '';
      const isPlayerHome = snap.villagers.getPlayerHomeId(snap.buildings) === inst.id;
      this.hitTargets.push({
        x,
        y,
        radius: 9,
        title: isPlayerHome ? `★ ${tier.name} (Your Family Home)` : tier.name,
        detail: `${inst.state === 'damaged' ? (hp <= 0 ? 'BREACHED' : `Damaged (${hp}/${maxHp} HP)`) : inst.state === 'active' ? `Active (${hp}/${maxHp} HP)${triageInfo}` : inst.state === 'building' ? 'Under Construction' : 'Staked Plan'} (Tile ${Math.floor(centerTx)}, ${Math.floor(centerTy)})`,
      });
    }

    // 5b. Walled Timber & Massive Stone Fortress Perimeter Outlines (shown once revealed from fog!)
    for (const fo of snap.fortressOutlines) {
      const fCenterTx = (fo.minTx + fo.maxTx) * 0.5;
      const fCenterTy = (fo.minTy + fo.maxTy) * 0.5;
      if (!this.mapState.isTileRevealed(fCenterTx, fCenterTy) && !this.mapState.isTileRevealed(fCenterTx, fo.maxTy)) {
        continue;
      }
      const f1 = this.worldToCanvas(tileToScreen(fo.minTx, fo.minTy, 0).x, tileToScreen(fo.minTx, fo.minTy, 0).y);
      const f2 = this.worldToCanvas(tileToScreen(fo.maxTx, fo.minTy, 0).x, tileToScreen(fo.maxTx, fo.minTy, 0).y);
      const f3 = this.worldToCanvas(tileToScreen(fo.maxTx, fo.maxTy, 0).x, tileToScreen(fo.maxTx, fo.maxTy, 0).y);
      const f4 = this.worldToCanvas(tileToScreen(fo.minTx, fo.maxTy, 0).x, tileToScreen(fo.minTx, fo.maxTy, 0).y);
      ctx.save();
      ctx.strokeStyle = fo.style === 'stone' ? '#C7C5B5' : '#6E4730';
      ctx.lineWidth = fo.style === 'stone' ? 3.0 : 2.5;
      ctx.beginPath();
      ctx.moveTo(f1.x, f1.y);
      ctx.lineTo(f2.x, f2.y);
      ctx.lineTo(f3.x, f3.y);
      ctx.lineTo(f4.x, f4.y);
      ctx.closePath();
      ctx.stroke();
      ctx.strokeStyle = '#C24A44';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.restore();
    }

    // 5b-2. Elevation Terrace contours & Attuned Fast-Travel Waystone markers
    if (snap.terraces) {
      for (const tr of snap.terraces) {
        const tMidTx = (tr.minTx + tr.maxTx) * 0.5;
        const tMidTy = (tr.minTy + tr.maxTy) * 0.5;
        if (!this.mapState.isTileRevealed(tMidTx, tMidTy)) continue;
        const p1 = this.worldToCanvas(tileToScreen(tr.minTx, tr.minTy, 0).x, tileToScreen(tr.minTx, tr.minTy, 0).y);
        const p2 = this.worldToCanvas(tileToScreen(tr.maxTx, tr.minTy, 0).x, tileToScreen(tr.maxTx, tr.minTy, 0).y);
        const p3 = this.worldToCanvas(tileToScreen(tr.maxTx, tr.maxTy, 0).x, tileToScreen(tr.maxTx, tr.maxTy, 0).y);
        const p4 = this.worldToCanvas(tileToScreen(tr.minTx, tr.maxTy, 0).x, tileToScreen(tr.minTx, tr.maxTy, 0).y);
        ctx.save();
        ctx.fillStyle = 'rgba(207, 203, 182, 0.25)';
        ctx.strokeStyle = '#6E706C';
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y);
        ctx.lineTo(p2.x, p2.y);
        ctx.lineTo(p3.x, p3.y);
        ctx.lineTo(p4.x, p4.y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
    if (snap.exploration) {
      for (const poi of allPois) {
        if (poi.category !== 'waystone' || !this.mapState.isTileRevealed(poi.tx, poi.ty)) continue;
        const wsId = poi.id.replace(/^poi-/, '');
        const attuned = snap.exploration.isWaystoneAttuned(wsId);
        const scr = tileToScreen(poi.tx, poi.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.save();
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(x, y - 7);
        ctx.lineTo(x + 6, y);
        ctx.lineTo(x, y + 7);
        ctx.lineTo(x - 6, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = attuned ? '#92C8C8' : '#6E706C';
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 4, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 4, y);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        this.hitTargets.push({
          x,
          y,
          radius: 10,
          title: attuned ? `✦ ${poi.name} (Attuned)` : poi.name,
          detail: attuned ? 'Click to Fast Travel here!' : 'Dormant — visit and press [E] to attune.',
          waystoneId: attuned ? wsId : undefined,
        });
      }
      for (const inst of snap.buildings.getAll()) {
        if (inst.defId !== 'waystone' || inst.state !== 'active') continue;
        const scr = tileToScreen(inst.tx, inst.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.fillStyle = '#1E2024';
        ctx.fillRect(x - 5, y - 5, 10, 10);
        ctx.fillStyle = '#92C8C8';
        ctx.fillRect(x - 3, y - 3, 6, 6);
        this.hitTargets.push({
          x,
          y,
          radius: 11,
          title: `✦ Village Waystone (Attuned)`,
          detail: 'Click to Fast Travel back to your Village!',
          waystoneId: inst.id,
        });
      }
    }

    // 5c. Active Fishing Ripple Spots & Launched Rowboats (revealed from fog)
    if (snap.fishing) {
      for (const sp of snap.fishing.spots) {
        if (!sp.active || !this.mapState.isTileRevealed(sp.tx, sp.ty)) continue;
        const scr = tileToScreen(sp.tx, sp.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.fillStyle = '#92C8C8';
        ctx.fillRect(x - 2, y - 2, 4, 4);
        this.hitTargets.push({
          x,
          y,
          radius: 7,
          title: sp.waterKind === 'lake' && sp.depth >= 0.36 ? 'Deep Lake Fishing Spot' : 'Active Fishing Spot',
          detail: 'Rippling fish shoal — faster bites & rare Salmon / Pike odds!',
        });
      }
      for (const b of snap.fishing.boats) {
        if (!this.mapState.isTileRevealed(b.tx, b.ty)) continue;
        const scr = tileToScreen(b.tx, b.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const x = Math.round(pt.x);
        const y = Math.round(pt.y);
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(x, y - 5);
        ctx.lineTo(x + 5, y);
        ctx.lineTo(x, y + 5);
        ctx.lineTo(x - 5, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#4678A8';
        ctx.beginPath();
        ctx.moveTo(x, y - 3);
        ctx.lineTo(x + 3, y);
        ctx.lineTo(x, y + 3);
        ctx.lineTo(x - 3, y);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F5F2E0';
        ctx.fillRect(x - 1, y - 1, 2, 2);
        this.hitTargets.push({
          x,
          y,
          radius: 8,
          title: b.name,
          detail: snap.fishing.boardedBoatId === b.id ? 'Currently rowing' : 'Moored Rowboat — press E nearby to board',
        });
      }
    }

    // 6. Placed Overworld Wooden Storage Chests & Bandit Camp/Fortress Treasure Chests (hidden under fog until revealed!)
    for (const chest of snap.storage.getOverworldChests()) {
      if (!this.mapState.isTileRevealed(chest.tx, chest.ty)) continue;
      const scr = tileToScreen(chest.tx, chest.ty, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      const x = Math.round(pt.x);
      const y = Math.round(pt.y);
      const isBanditLoot = isBanditLootChestId(chest.id);
      ctx.fillStyle = '#1E2024';
      ctx.fillRect(x - 4, y - 3, 8, 7);
      ctx.fillStyle = isBanditLoot ? '#EAB444' : '#C09266';
      ctx.fillRect(x - 3, y - 2, 6, 5);
      ctx.fillStyle = isBanditLoot ? '#F5F2E0' : '#EAB444';
      ctx.fillRect(x - 1, y - 1, 2, 2);

      this.hitTargets.push({
        x,
        y,
        radius: 8,
        title: chest.label,
        detail: isBanditLoot
          ? `Bandit Warlord's Loot Chest (Tile ${Math.floor(chest.tx)}, ${Math.floor(chest.ty)})`
          : `18-Slot Storage Chest (Tile ${Math.floor(chest.tx)}, ${Math.floor(chest.ty)})`,
      });
    }

    // 7. Discovered Points of Interest (POIs) — markers first, then de-overlapped labels after Hero marker
    const placedLabels: Array<{ x1: number; y1: number; x2: number; y2: number }> = [];
    const pScrPreview = tileToScreen(snap.playerTx, snap.playerTy, 0);
    const pPtPreview = this.worldToCanvas(pScrPreview.x, pScrPreview.y);
    // Reserve Hero dot bounding box so POI text labels never sit underneath the green Hero marker
    placedLabels.push({
      x1: pPtPreview.x - 10,
      y1: pPtPreview.y - 10,
      x2: pPtPreview.x + 10,
      y2: pPtPreview.y + 10,
    });
    for (const poi of discoveredList) {
      this.drawPoiMarker(ctx, poi, snap.diplomacy);
    }

    // 7b. Ocean Sea Lanes & Live Trade Caravans / Merchant Ships
    if (snap.diplomacy) {
      for (const spec of snap.diplomacy.getCitySpecs()) {
        if (!spec.isCoastal || !spec.seaRoute || spec.seaRoute.length < 2) continue;
        if (!snap.diplomacy.isCityDiscovered(spec.id) && !this.mapState.isTileRevealed(spec.centerTx, spec.centerTy)) continue;
        ctx.save();
        ctx.strokeStyle = 'rgba(146, 200, 200, 0.55)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        for (let si = 0; si < spec.seaRoute.length; si++) {
          const wp = spec.seaRoute[si];
          const wScr = tileToScreen(wp.tx, wp.ty, 0);
          const wPt = this.worldToCanvas(wScr.x, wScr.y);
          if (si === 0) ctx.moveTo(wPt.x, wPt.y);
          else ctx.lineTo(wPt.x, wPt.y);
        }
        ctx.stroke();
        ctx.restore();
      }
      for (const c of snap.diplomacy.caravans) {
        const visibleCaravan =
          this.mapState.isTileRevealed(c.tx, c.ty) ||
          c.direction === 'outgoing' ||
          (c.direction === 'incoming' && snap.diplomacy.isCityDiscovered(c.cityId));
        if (!visibleCaravan) continue;
        const cScr = tileToScreen(c.tx, c.ty, 0);
        const cPt = this.worldToCanvas(cScr.x, cScr.y);
        const cx = Math.round(cPt.x);
        const cy = Math.round(cPt.y);
        const isSea = c.transportMode === 'sea';
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(cx, cy - (isSea ? 6 : 5));
        ctx.lineTo(cx + (isSea ? 6 : 5), cy);
        ctx.lineTo(cx, cy + (isSea ? 6 : 5));
        ctx.lineTo(cx - (isSea ? 6 : 5), cy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = c.underAmbush
          ? '#FF4E48'
          : isSea
            ? '#4678A8'
            : c.direction === 'inter_city'
              ? '#62D4FF'
              : c.direction === 'outgoing'
                ? '#62F28A'
                : '#F6D878';
        ctx.beginPath();
        ctx.moveTo(cx, cy - (isSea ? 4 : 3));
        ctx.lineTo(cx + (isSea ? 4 : 3), cy);
        ctx.lineTo(cx, cy + (isSea ? 4 : 3));
        ctx.lineTo(cx - (isSea ? 4 : 3), cy);
        ctx.closePath();
        ctx.fill();
        if (isSea) {
          ctx.fillStyle = '#F5F2E0';
          ctx.fillRect(cx - 1, cy - 2, 2, 3);
        }

        const cartText = isSea
          ? 'Merchant Ship'
          : c.cartBuildingIds && c.cartBuildingIds.length > 0
            ? `${c.cartBuildingIds.length} Cart${c.cartBuildingIds.length === 1 ? '' : 's'}`
            : '';
        const haulText = isSea
          ? 'Ocean Sea Route'
          : c.handPushed
            ? 'Hand-Pushed'
            : `${c.packDonkeys ?? 0} Donkey / ${c.draftHorses ?? 0} Horse`;
        const escText = c.escorts && c.escorts.length > 0 ? ` · ${c.escorts.length} Escort${c.escorts.length === 1 ? '' : 's'}` : '';
        const cargoText = c.cargo.map((it) => `${it.count}× ${it.itemId.replace(/_/g, ' ')}`).join(', ');
        const noun = isSea ? 'Merchant Ship' : 'Caravan';
        const baseTitle =
          c.direction === 'inter_city'
            ? `${c.cityName} → ${c.destCityId ?? ''} ${noun}`
            : c.direction === 'outgoing'
              ? `${c.driverName ? `${c.driverName}'s ` : 'Village '}${noun} → ${c.cityName}`
              : `${c.cityName} ${c.isSurplusPeddler ? `Surplus ${noun}` : `Delivery ${noun}`}`;
        this.hitTargets.push({
          x: cx,
          y: cy,
          radius: 9,
          title: c.underAmbush
            ? `${c.ambushSource === 'rival_privateer' ? 'RIVAL RAID!' : 'AMBUSHED!'} ${baseTitle}`
            : baseTitle,
          detail: c.underAmbush
            ? `${c.ambushSource === 'rival_privateer' && c.ambushRivalCityName ? `${c.ambushRivalCityName} privateers raiding!` : 'Highway bandits attacking!'}${escText || ' Ride out to rescue!'}`
            : c.direction === 'inter_city'
              ? `Hauling real trade stock (${cargoText || 'empty'})`
              : c.direction === 'outgoing'
                ? c.state === 'to_city'
                  ? `${cartText}${cartText ? ' · ' : ''}${haulText}${escText} · Delivering ${cargoText || 'livestock'}`
                  : c.state === 'parked'
                    ? `Unloading at ${c.cityName}`
                    : `Returning home (${c.paymentCoins ? `+${c.paymentCoins} Coins` : 'goods'})`
                : c.state === 'parked'
                  ? `Parked near village — press E to buy surplus!`
                  : c.state === 'to_village'
                    ? `Delivering ${cargoText || 'goods'}`
                    : `Returning to ${c.cityName}`,
        });
      }
      // City Military Scouts patrolling the frontier (shown once revealed by Fog of War)
      for (const sc of snap.diplomacy.cityScouts) {
        if (!this.mapState.isTileRevealed(sc.tx, sc.ty)) continue;
        const sScr = tileToScreen(sc.tx, sc.ty, 0);
        const sPt = this.worldToCanvas(sScr.x, sScr.y);
        const sx = Math.round(sPt.x);
        const sy = Math.round(sPt.y);
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 6);
        ctx.lineTo(sx + 5, sy + 3);
        ctx.lineTo(sx - 5, sy + 3);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = sc.state === 'returning' ? '#62F28A' : '#EAB444';
        ctx.beginPath();
        ctx.moveTo(sx, sy - 4);
        ctx.lineTo(sx + 3.5, sy + 2);
        ctx.lineTo(sx - 3.5, sy + 2);
        ctx.closePath();
        ctx.fill();
        this.hitTargets.push({
          x: sx,
          y: sy,
          radius: 8,
          title: `${sc.cityName} Military Scout`,
          detail:
            sc.state === 'returning'
              ? 'Returning home after establishing diplomatic contact.'
              : 'Patrolling the frontier to make contact with your settlement.',
        });
      }
    }

    // 7c. Owned Livestock & Herds
    if (snap.livestock) {
      for (const a of snap.livestock.getOwnedAnimals()) {
        if (a.inTransitCaravanId) continue;
        const scr = tileToScreen(a.tx, a.ty, 0);
        const pt = this.worldToCanvas(scr.x, scr.y);
        const ax = Math.round(pt.x);
        const ay = Math.round(pt.y);
        ctx.fillStyle = '#1E2024';
        ctx.fillRect(ax - 3, ay - 3, 6, 6);
        ctx.fillStyle = LIVESTOCK_DEFS[a.species].canRide ? '#4678A8' : '#EAB444';
        ctx.fillRect(ax - 2, ay - 2, 4, 4);
        this.hitTargets.push({
          x: ax,
          y: ay,
          radius: 7,
          title: `${a.name} (${LIVESTOCK_DEFS[a.species].label})`,
          detail: `${a.assignment.replace('_', ' ')} · Tile ${Math.floor(a.tx)}, ${Math.floor(a.ty)}`,
        });
      }
    }

    // 7d. Active Seasonal Festival Grounds Marker
    if (snap.festivals?.isActive) {
      const fDef = snap.festivals.getActiveDef();
      if (fDef) {
        const fScr = tileToScreen(snap.festivals.stallTx, snap.festivals.stallTy, 0);
        const fPt = this.worldToCanvas(fScr.x, fScr.y);
        const fx = Math.round(fPt.x);
        const fy = Math.round(fPt.y);
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(fx, fy - 7);
        ctx.lineTo(fx + 6, fy);
        ctx.lineTo(fx, fy + 7);
        ctx.lineTo(fx - 6, fy);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F6D878';
        ctx.beginPath();
        ctx.moveTo(fx, fy - 5);
        ctx.lineTo(fx + 4, fy);
        ctx.lineTo(fx, fy + 5);
        ctx.lineTo(fx - 4, fy);
        ctx.closePath();
        ctx.fill();
        this.hitTargets.push({
          x: fx,
          y: fy,
          radius: 9,
          title: fDef.name,
          detail: `Merchant ${fDef.merchantName} · Visit the festival stall in town!`,
        });
      }
    }

    // 8. Persistent Dropped Travel Packs (Corpse-Run Recovery Beacon!)
    for (const pack of snap.droppedPacks) {
      const scr = tileToScreen(pack.tx, pack.ty, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      const x = Math.round(pt.x);
      const y = Math.round(pt.y);
      const totalItems = pack.items.reduce((s, st) => s + st.count, 0);

      ctx.strokeStyle = '#F6D878';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#1E2024';
      ctx.fillRect(x - 4, y - 4, 8, 8);
      ctx.fillStyle = '#C24A44';
      ctx.fillRect(x - 3, y - 3, 6, 6);
      ctx.fillStyle = '#F6D878';
      ctx.fillRect(x - 1, y - 1, 2, 2);

      this.hitTargets.push({
        x,
        y,
        radius: 10,
        title: `Dropped Travel Pack (${totalItems} items)`,
        detail: `Return here and press E to reclaim your dropped resources (Tile ${Math.floor(pack.tx)}, ${Math.floor(pack.ty)})`,
      });
    }

    // 8b. Live Villagers (Residents, Visitors & Discovered Captives)
    for (const v of snap.villagers.villagers) {
      if (v.status === 'captive' && !this.mapState.isTileRevealed(v.tx, v.ty)) continue;
      const scr = tileToScreen(v.tx, v.ty, 0);
      const pt = this.worldToCanvas(scr.x, scr.y);
      const x = Math.round(pt.x);
      const y = Math.round(pt.y);
      const isCaptive = v.status === 'captive';
      const isVisitor = v.status === 'visiting';
      const isSpouse = v.status === 'resident' && isPlayerSpouseId(v.spouseId);
      const isPlayersKid =
        v.status === 'resident' && Boolean(v.parentIds?.some((pid) => isPlayerSpouseId(pid)));
      const isSick = Boolean(v.ailment);
      const fillCol = isCaptive
        ? '#EAB444'
        : isVisitor
          ? '#B0D676'
          : isSpouse
            ? '#F28C8C'
            : isPlayersKid
              ? '#F6D878'
              : '#62C8FF';

      if (isSick && v.ailment) {
        const pulse = 0.5 + 0.5 * Math.sin(Date.now() * 0.009);
        const haloColor = v.ailment.progress >= 65 ? 'rgba(194, 74, 68,' : 'rgba(234, 180, 68,';
        ctx.strokeStyle = `${haloColor} ${0.55 + pulse * 0.4})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(x, y, 7.5 + pulse * 1.5, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.fillStyle = '#1E2024';
      ctx.beginPath();
      ctx.arc(x, y, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = fillCol;
      ctx.beginPath();
      ctx.arc(x, y, 3.3, 0, Math.PI * 2);
      ctx.fill();

      const trait = VILLAGER_TRAITS[v.trait];
      const sickTag = v.ailment ? ` · SICK (${Math.round(v.ailment.progress)}%)` : '';
      const familyTag = isSpouse
        ? ' (Your Spouse)'
        : isPlayersKid
          ? ` (Your Child · ${v.lifeStage.charAt(0).toUpperCase() + v.lifeStage.slice(1)})`
          : '';
      this.hitTargets.push({
        x,
        y,
        radius: 9,
        title: isCaptive
          ? `${v.name} (Captive — Rescue!)`
          : v.inCaveId
            ? `${v.name} (Mining Underground)${familyTag}`
            : `${v.name}${familyTag} (${trait.name})${sickTag}`,
        detail: `${v.taskLabel} · Tile ${Math.floor(v.tx)}, ${Math.floor(v.ty)}`,
      });
    }

    // 8c. Incoming Raid Warning Marker & Active Raiders
    if (snap.raids && snap.enemies) {
      const rSnap = snap.raids.getHudSnapshot(snap.enemies);
      if (rSnap.phase === 'warning') {
        const sScr = tileToScreen(rSnap.spawnTx, rSnap.spawnTy, 0);
        const sPt = this.worldToCanvas(sScr.x, sScr.y);
        const tScr = tileToScreen(TOWN_CENTER_TX, TOWN_CENTER_TY, 0);
        const tPt = this.worldToCanvas(tScr.x, tScr.y);
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = 'rgba(234, 180, 68, 0.85)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(sPt.x, sPt.y);
        ctx.lineTo(tPt.x, tPt.y);
        ctx.stroke();
        ctx.restore();

        const rx = Math.round(sPt.x);
        const ry = Math.round(sPt.y);
        ctx.fillStyle = '#1E2024';
        ctx.beginPath();
        ctx.moveTo(rx, ry - 9);
        ctx.lineTo(rx + 9, ry);
        ctx.lineTo(rx, ry + 9);
        ctx.lineTo(rx - 9, ry);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#C24A44';
        ctx.beginPath();
        ctx.moveTo(rx, ry - 6);
        ctx.lineTo(rx + 6, ry);
        ctx.lineTo(rx, ry + 6);
        ctx.lineTo(rx - 6, ry);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = '#F6D878';
        ctx.fillRect(rx - 1, ry - 3, 2, 4);
        ctx.fillRect(rx - 1, ry + 2, 2, 2);

        this.hitTargets.push({
          x: rx,
          y: ry,
          radius: 11,
          title: `Incoming Raid: ${rSnap.factionLabel}`,
          detail: `Wave ${rSnap.waveNumber} from ${rSnap.approachLabel} (${Math.ceil(rSnap.warningTimerSec)}s)`,
        });
      } else if (rSnap.phase === 'active') {
        for (const e of snap.enemies.getActiveRaiders()) {
          const eScr = tileToScreen(e.tx, e.ty, 0);
          const ePt = this.worldToCanvas(eScr.x, eScr.y);
          const ex = Math.round(ePt.x);
          const ey = Math.round(ePt.y);
          ctx.fillStyle = '#1E2024';
          ctx.fillRect(ex - 4, ey - 4, 8, 8);
          ctx.fillStyle = '#C24A44';
          ctx.fillRect(ex - 3, ey - 3, 6, 6);
          ctx.fillStyle = '#F5F2E0';
          ctx.fillRect(ex - 1, ey - 1, 2, 2);

          this.hitTargets.push({
            x: ex,
            y: ey,
            radius: 8,
            title: `Raider: ${ENEMY_DEFS[e.kind].name}`,
            detail: `HP ${e.hp}/${e.maxHp} · Tile ${Math.floor(e.tx)}, ${Math.floor(e.ty)}`,
          });
        }
      }
    }

    // 9. Custom Player Waypoint Pins
    for (const pin of this.mapState.getCustomPins()) {
      this.drawCustomPin(ctx, pin);
    }

    // 10. Live Player Location Marker & Directional Pointer
    const pScr = tileToScreen(snap.playerTx, snap.playerTy, 0);
    const pPt = this.worldToCanvas(pScr.x, pScr.y);
    const px = Math.round(pPt.x);
    const py = Math.round(pPt.y);

    ctx.fillStyle = '#1E2024';
    ctx.beginPath();
    ctx.arc(px, py, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#62F28A';
    ctx.beginPath();
    ctx.arc(px, py, 4.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#F5F2E0';
    ctx.fillRect(px - 1, py - 1, 2, 2);

    this.hitTargets.push({
      x: px,
      y: py,
      radius: 10,
      title: 'Your Hero',
      detail: `${snap.locationLabel} · Tile ${snap.playerTx.toFixed(1)}, ${snap.playerTy.toFixed(1)} · Facing ${snap.playerFacing}`,
    });

    // 10b. Crisp de-overlapped POI text labels (drawn after pins/hero so labels stay crisp and never collide)
    for (const poi of discoveredList) {
      this.drawPoiLabel(ctx, poi, placedLabels);
    }

    // 11. Subtle Compass Rose in Top-Right of Map Canvas
    ctx.fillStyle = 'rgba(24, 26, 30, 0.8)';
    ctx.fillRect(this.canvasW - 44, 8, 36, 36);
    ctx.strokeStyle = '#585856';
    ctx.lineWidth = 1;
    ctx.strokeRect(this.canvasW - 44, 8, 36, 36);
    ctx.fillStyle = '#F6D878';
    ctx.font = 'bold 10px monospace';
    ctx.textAlign = 'center';
    ctx.fillText('N', this.canvasW - 26, 20);
    ctx.fillStyle = '#CFCBB6';
    ctx.font = '9px monospace';
    ctx.fillText('S', this.canvasW - 26, 40);
    ctx.fillText('W', this.canvasW - 37, 30);
    ctx.fillText('E', this.canvasW - 15, 30);

    // 12. Side Panel Discovered Landmarks List
    this.renderPoiSidebar(discoveredList);
  }

  private drawPoiMarker(ctx: CanvasRenderingContext2D, poi: WorldPoiDef, diplomacy?: DiplomacyManager): void {
    const scr = tileToScreen(poi.tx, poi.ty, 0);
    const pt = this.worldToCanvas(scr.x, scr.y);
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);
    let col = POI_COLORS[poi.category];
    let title = poi.name;
    let detail = `${poi.description} (Tile ${Math.floor(poi.tx)}, ${Math.floor(poi.ty)})`;

    if (poi.category === 'city' && diplomacy) {
      const cid = poi.id.replace('poi-city-', '') as import('../sim/worldGen').CityId;
      const spec = diplomacy.getCitySpec(cid);
      if (spec) {
        const st = diplomacy.getCityState(cid);
        const stance = diplomacy.getStance(cid);
        col =
          stance === 'allied'
            ? '#62F28A'
            : stance === 'friendly'
              ? '#72A44C'
              : stance === 'hostile'
                ? '#C24A44'
                : '#4678A8';
        title = `${spec.name} · ${stance.toUpperCase()} (${st.standing >= 0 ? `+${st.standing}` : st.standing})`;
        detail = `${spec.title} — Envoy ${spec.envoyName} (Tile ${Math.floor(poi.tx)}, ${Math.floor(poi.ty)})`;
      }
    }

    // Crisp shield/diamond POI emblem
    ctx.fillStyle = '#1E2024';
    ctx.beginPath();
    ctx.moveTo(x, y - (poi.category === 'city' ? 8 : 6));
    ctx.lineTo(x + (poi.category === 'city' ? 8 : 6), y);
    ctx.lineTo(x, y + (poi.category === 'city' ? 8 : 6));
    ctx.lineTo(x - (poi.category === 'city' ? 8 : 6), y);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.moveTo(x, y - (poi.category === 'city' ? 5.5 : 4));
    ctx.lineTo(x + (poi.category === 'city' ? 5.5 : 4), y);
    ctx.lineTo(x, y + (poi.category === 'city' ? 5.5 : 4));
    ctx.lineTo(x - (poi.category === 'city' ? 5.5 : 4), y);
    ctx.closePath();
    ctx.fill();

    this.hitTargets.push({
      x,
      y,
      radius: 11,
      title,
      detail,
    });
  }

  private drawPoiLabel(
    ctx: CanvasRenderingContext2D,
    poi: WorldPoiDef,
    placedBoxes: Array<{ x1: number; y1: number; x2: number; y2: number }>,
  ): void {
    const scr = tileToScreen(poi.tx, poi.ty, 0);
    const pt = this.worldToCanvas(scr.x, scr.y);
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);

    ctx.font = 'bold 9px monospace';
    ctx.textAlign = 'center';
    const textW = ctx.measureText(poi.name).width;
    const boxW = Math.round(textW + 6);
    const boxH = 11;
    const lx = Math.round(Math.max(boxW / 2 + 4, Math.min(this.canvasW - boxW / 2 - 4, x)));

    // Try candidate vertical offsets (prefer below pond or above other POIs) until collision-free
    const preferBelow = poi.id === 'forest_pond';
    const candidates = preferBelow ? [y + 16, y - 9, y + 28, y - 21] : [y - 9, y + 16, y - 21, y + 28];
    let ly = candidates[0];
    for (const cy of candidates) {
      if (cy < 12 || cy > this.canvasH - 4) continue;
      const box = { x1: lx - boxW / 2, y1: cy - 8, x2: lx + boxW / 2, y2: cy - 8 + boxH };
      const collides = placedBoxes.some(
        (b) => !(box.x2 + 2 < b.x1 || box.x1 - 2 > b.x2 || box.y2 + 1 < b.y1 || box.y1 - 1 > b.y2),
      );
      if (!collides) {
        ly = cy;
        break;
      }
    }

    const finalBox = { x1: lx - boxW / 2, y1: ly - 8, x2: lx + boxW / 2, y2: ly - 8 + boxH };
    placedBoxes.push(finalBox);

    ctx.fillStyle = 'rgba(20, 22, 26, 0.84)';
    ctx.fillRect(Math.round(finalBox.x1), Math.round(finalBox.y1), boxW, boxH);
    ctx.fillStyle = '#F5F2E0';
    ctx.fillText(poi.name, lx, Math.round(ly));
  }

  private drawCustomPin(ctx: CanvasRenderingContext2D, pin: CustomMapPin): void {
    const scr = tileToScreen(pin.tx, pin.ty, 0);
    const pt = this.worldToCanvas(scr.x, scr.y);
    const x = Math.round(pt.x);
    const y = Math.round(pt.y);

    // Crisp pixel pennant flag pin
    ctx.fillStyle = '#1E2024';
    ctx.fillRect(x - 1, y - 11, 3, 12);
    ctx.fillRect(x + 1, y - 11, 9, 7);
    ctx.fillStyle = '#F5F2E0';
    ctx.fillRect(x, y - 10, 1, 10);
    ctx.fillStyle = '#EAB444';
    ctx.fillRect(x + 1, y - 10, 8, 5);
    ctx.fillStyle = '#C24A44';
    ctx.fillRect(x + 2, y - 9, 5, 3);

    this.hitTargets.push({
      x: x + 2,
      y: y - 5,
      radius: 10,
      title: pin.label,
      detail: `Custom Waypoint (Tile ${Math.floor(pin.tx)}, ${Math.floor(pin.ty)}) · Click to remove`,
    });
  }

  private renderPoiSidebar(discovered: WorldPoiDef[]): void {
    this.poiListEl.innerHTML = '';
    for (const poi of discovered) {
      const row = document.createElement('div');
      row.className = 'map-poi-item';
      row.innerHTML = `
        <div class="map-poi-head">
          <strong>${poi.name}</strong>
          <span class="inv-cat-tag" style="border-color:${POI_COLORS[poi.category]}">${POI_BADGE_LABELS[poi.category]}</span>
        </div>
        <div class="map-poi-desc">${poi.description}</div>
      `;
      this.poiListEl.appendChild(row);
    }
    const undiscoveredCount = Math.max(0, this.mapState.getPois().length - discovered.length);
    if (undiscoveredCount > 0) {
      const hint = document.createElement('div');
      hint.className = 'map-poi-undiscovered';
      hint.textContent = `+ ${undiscoveredCount} undiscovered landmark${undiscoveredCount === 1 ? '' : 's'} veiled in fog — explore the outer trails to uncover them!`;
      this.poiListEl.appendChild(hint);
    }
  }
}
