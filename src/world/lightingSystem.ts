import {
  BlurFilter,
  ColorMatrixFilter,
  Container,
  Graphics,
  Matrix,
  Rectangle,
  RenderTexture,
  Sprite,
  Texture,
  TilingSprite,
  type Application,
} from 'pixi.js';
import type { Season } from '../engine/palette';
import type { SunLightState } from './environment';

export type LightingSceneMode = 'overworld' | 'cave' | 'interior';

export interface PointLightDesc {
  /** World-space X (logical px) */
  x: number;
  /** World-space Y (logical px) */
  y: number;
  /** World-space horizontal radius (logical px) */
  radius: number;
  /** 24-bit RGB hex color */
  color: number;
  /** Additive intensity (0..1.6) */
  intensity: number;
  /** Optional vertical squash factor for isometric ground feel (default 0.78) */
  squashY?: number;
}

export interface ShadowProjectionProfile {
  kind: 'standard' | 'building' | 'wall' | 'none';
  /** True if sprite already owns an exact baked static contactShadowSprite on shadowLayer */
  hasStaticContactAO?: boolean;
  /** Dynamic 2:1 elliptical contact AO radii for characters, animals, carts, boats, pickups */
  contactRx?: number;
  contactRy?: number;
  /** Scale multiplier on projected shadow length (e.g. 0.72 for tall 2-story buildings) */
  heightScale?: number;
  /** Ground vertical lift in logical pixels (e.g. pickup hopZ) */
  liftY?: number;
  /** Pre-measured building 2-half sloped ground projection */
  tipX?: number;
  tipY?: number;
  mL?: number;
  mR?: number;
  leftTex?: Texture;
  rightTex?: Texture;
  /** Pre-measured wall single-slope projection */
  wallSlope?: number;
  wallBaseY?: number;
}

export interface SceneAmbientOverride {
  ambientRgb: [number, number, number];
  shadowColor: number;
  shadowAlpha: number;
  penumbra: number;
}

export interface RenderLightingParams {
  dt: number;
  elapsedSec: number;
  sceneMode: LightingSceneMode;
  season: Season;
  sunState: SunLightState;
  emissiveStrength: number;
  camX: number;
  camY: number;
  viewW: number;
  viewH: number;
  casterContainers: readonly Container[];
  lights: readonly PointLightDesc[];
  villagerLanterns: readonly { x: number; y: number; flicker?: number }[];
  ambientOverride?: SceneAmbientOverride;
}

interface Firefly {
  x: number;
  y: number;
  vx: number;
  vy: number;
  phase: number;
  speed: number;
}

const spriteProfiles = new WeakMap<Sprite, ShadowProjectionProfile>();
const textureProfiles = new WeakMap<Texture, ShadowProjectionProfile>();

export function setSpriteShadowProfile(sprite: Sprite, profile: ShadowProjectionProfile): void {
  spriteProfiles.set(sprite, profile);
}

export function getSpriteShadowProfile(sprite: Sprite): ShadowProjectionProfile | undefined {
  return spriteProfiles.get(sprite);
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function rgb01ToHex(rgb: [number, number, number]): number {
  const r = Math.round(clamp(rgb[0], 0, 1) * 255);
  const g = Math.round(clamp(rgb[1], 0, 1) * 255);
  const b = Math.round(clamp(rgb[2], 0, 1) * 255);
  return (r << 16) | (g << 8) | b;
}

// Single reusable scratch canvas for one-time building/wall base-slope measurement
let measureCanvas: HTMLCanvasElement | null = null;
let measureCtx: CanvasRenderingContext2D | null = null;

function readTextureAlpha(tex: Texture): { data: Uint8ClampedArray; w: number; h: number } | null {
  const w = Math.max(1, Math.round(tex.frame.width));
  const h = Math.max(1, Math.round(tex.frame.height));
  const res = tex.source.resource as CanvasImageSource | undefined;
  if (!res || typeof document === 'undefined') return null;

  try {
    if (!measureCanvas) {
      measureCanvas = document.createElement('canvas');
      measureCtx = measureCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (!measureCtx) return null;
    if (measureCanvas.width !== w) measureCanvas.width = w;
    if (measureCanvas.height !== h) measureCanvas.height = h;
    measureCtx.clearRect(0, 0, w, h);
    measureCtx.drawImage(
      res,
      tex.frame.x,
      tex.frame.y,
      w,
      h,
      0,
      0,
      w,
      h,
    );
    const data = measureCtx.getImageData(0, 0, w, h).data;
    return { data, w, h };
  } catch {
    return null;
  }
}

/**
 * Measures the true 2:1 ground-contact silhouette edges of a building or wall texture once
 * and caches zero-copy sub-texture slices so projected shadows stay mathematically pinned
 * to both angled wall bases with zero floating corners or tearing!
 */
export function getOrMeasureBuildingProfile(
  tex: Texture,
  kind: 'building' | 'wall',
  opts?: { heightScale?: number },
): ShadowProjectionProfile {
  const cached = textureProfiles.get(tex);
  if (cached && cached.kind === kind) return cached;

  const w = Math.max(1, Math.round(tex.frame.width));
  const h = Math.max(1, Math.round(tex.frame.height));
  const heightScale = opts?.heightScale ?? (h >= 200 ? 0.72 : h >= 150 ? 0.82 : 0.92);

  const img = readTextureAlpha(tex);
  if (!img) {
    const fallback: ShadowProjectionProfile =
      kind === 'wall'
        ? { kind: 'wall', hasStaticContactAO: true, wallSlope: 0.5, wallBaseY: h * 0.82, heightScale }
        : { kind: 'standard', hasStaticContactAO: true, heightScale };
    textureProfiles.set(tex, fallback);
    return fallback;
  }

  const { data } = img;
  const colBottom = new Int16Array(w).fill(-1);
  let maxY = -1;
  let firstX = -1;
  let lastX = -1;

  for (let x = 0; x < w; x++) {
    for (let y = h - 1; y >= 0; y--) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        colBottom[x] = y;
        if (y > maxY) maxY = y;
        if (firstX < 0) firstX = x;
        lastX = x;
        break;
      }
    }
  }

  if (maxY < 0 || firstX < 0 || lastX <= firstX + 2) {
    const fallback: ShadowProjectionProfile = { kind: 'standard', hasStaticContactAO: true, heightScale };
    textureProfiles.set(tex, fallback);
    return fallback;
  }

  if (kind === 'wall') {
    const span = Math.max(4, lastX - firstX);
    const lSampleX = Math.min(w - 1, firstX + Math.max(1, Math.round(span * 0.14)));
    const rSampleX = Math.max(0, lastX - Math.max(1, Math.round(span * 0.14)));
    const sampleCol = (cx: number): number => {
      if (colBottom[cx] >= 0) return colBottom[cx];
      for (let d = 1; d < 12; d++) {
        if (cx + d < w && colBottom[cx + d] >= 0) return colBottom[cx + d];
        if (cx - d >= 0 && colBottom[cx - d] >= 0) return colBottom[cx - d];
      }
      return maxY;
    };
    const lY = sampleCol(lSampleX);
    const rY = sampleCol(rSampleX);
    const rawSlope = (rY - lY) / Math.max(1, rSampleX - lSampleX);
    const wallSlope = Math.abs(rawSlope) < 0.08 ? 0.5 : clamp(rawSlope, -0.6, 0.6);
    const midX = Math.round((firstX + lastX) * 0.5);
    const wallBaseY = sampleCol(midX);
    const profile: ShadowProjectionProfile = {
      kind: 'wall',
      hasStaticContactAO: true,
      wallSlope,
      wallBaseY,
      heightScale,
    };
    textureProfiles.set(tex, profile);
    return profile;
  }

  // Building: find median X of bottom-most grounded pixels -> apex corner (tipX, tipY)
  const lowXs: number[] = [];
  const bandTop = Math.max(0, maxY - 5);
  for (let x = 0; x < w; x++) {
    if (colBottom[x] >= bandTop) lowXs.push(x);
  }
  const medianX = lowXs.length > 0 ? lowXs[Math.floor(lowXs.length / 2)] : Math.round(w * 0.5);
  const tipX = clamp(medianX, Math.max(2, Math.floor(w * 0.18)), Math.min(w - 2, Math.ceil(w * 0.82)));
  const tipY = maxY;

  // Sample grounded edges along left and right sides to get accurate 2:1 wall slopes
  let leftX = -1;
  let leftY = tipY;
  for (let x = Math.max(0, firstX + Math.round((tipX - firstX) * 0.12)); x < tipX - 3; x++) {
    if (colBottom[x] >= Math.floor(h * 0.45)) {
      leftX = x;
      leftY = colBottom[x];
      break;
    }
  }

  let rightX = -1;
  let rightY = tipY;
  for (let x = Math.min(w - 1, lastX - Math.round((lastX - tipX) * 0.12)); x > tipX + 3; x--) {
    if (colBottom[x] >= Math.floor(h * 0.45)) {
      rightX = x;
      rightY = colBottom[x];
      break;
    }
  }

  const mL =
    leftX >= 0 && tipX - leftX >= 6
      ? clamp((tipY - leftY) / Math.max(1, tipX - leftX), 0.2, 0.62)
      : 0.48;
  const mR =
    rightX >= 0 && rightX - tipX >= 6
      ? clamp((rightY - tipY) / Math.max(1, rightX - tipX), -0.62, -0.2)
      : -0.48;

  const baseX = tex.frame.x;
  const baseY = tex.frame.y;
  const leftTex = new Texture({
    source: tex.source,
    frame: new Rectangle(baseX, baseY, tipX, h),
  });
  const rightTex = new Texture({
    source: tex.source,
    frame: new Rectangle(baseX + tipX, baseY, w - tipX, h),
  });

  const profile: ShadowProjectionProfile = {
    kind: 'building',
    hasStaticContactAO: true,
    heightScale,
    tipX,
    tipY,
    mL,
    mR,
    leftTex,
    rightTex,
  };
  textureProfiles.set(tex, profile);
  return profile;
}

function createWarmLightTexture(): Texture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.hypot(x + 0.5 - half, y + 0.5 - half) / half;
      if (dist >= 1) continue;
      const falloff = Math.pow(1 - dist, 1.85);
      const a = Math.round(falloff * 255);
      const i = (y * size + x) * 4;
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  return tex;
}

function createSunWashTexture(): Texture {
  const w = 128;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const grad = ctx.createLinearGradient(0, 0, w, 0);
  grad.addColorStop(0.0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.42)');
  grad.addColorStop(1.0, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  return tex;
}

function createContactEllipseTexture(): Texture {
  const w = 32;
  const h = 16;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const cx = w * 0.5;
  const cy = h * 0.5;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot((x + 0.5 - cx) / (cx - 1), (y + 0.5 - cy) / (cy - 1));
      if (dist >= 1) continue;
      const a = dist < 0.45 ? 165 : Math.round((1 - (dist - 0.45) / 0.55) * 165);
      const i = (y * w + x) * 4;
      d[i] = 18;
      d[i + 1] = 30;
      d[i + 2] = 32;
      d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  return tex;
}

function createSeamlessCloudTexture(): Texture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return Texture.WHITE;
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const tau = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = (y / size) * tau;
    for (let x = 0; x < size; x++) {
      const u = (x / size) * tau;
      // Periodic multi-octave cumulus harmonics -> 100% seamless tiling!
      const n1 = Math.sin(u + Math.cos(v) * 0.7) * Math.cos(v - Math.sin(u) * 0.6);
      const n2 = Math.sin(u * 2 + v + 1.1) * Math.cos(v * 2 - u * 1 + 0.5) * 0.52;
      const n3 = Math.sin(u * 3 - v * 2 + 2.3) * Math.cos(u * 2 + v * 3) * 0.25;
      const val = (n1 + n2 + n3) * 0.5 + 0.5;
      const mask = clamp((val - 0.44) / 0.42, 0, 1);
      const alpha = Math.round(mask * mask * (3 - 2 * mask) * 255);
      const i = (y * size + x) * 4;
      d[i] = 255;
      d[i + 1] = 255;
      d[i + 2] = 255;
      d[i + 3] = alpha;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'linear';
  tex.source.addressMode = 'repeat';
  return tex;
}

/**
 * Unified HD-2D Modern Lighting & Model-Based Shadow Engine:
 * - Single offscreen shadow RenderTexture (logical viewport res) with silhouette ColorMatrixFilter
 *   and soft penumbra BlurFilter — zero overlap double-darkening, zero per-sprite filters!
 * - Pre-measured 2-half sloped ground projection for wide 2:1 buildings & diagonal walls.
 * - Dynamic elliptical contact AO pool for moving entities/pickups.
 * - Half-resolution 2D deferred lightmap (`multiply`) where campfires, forges, windows, lanterns,
 *   torches, hearths, waystones, fireflies & villager lanterns carve real warm light from darkness.
 * - Seamless world-locked drifting cloud shadows on the overworld.
 */
export class LightingSystem {
  private readonly app: Application;
  private readonly lightingLayer: Container;
  private readonly worldEffectsLayer: Container;

  private readonly warmLightTex: Texture;
  private readonly sunWashTex: Texture;
  private readonly contactEllipseTex: Texture;
  private readonly cloudNoiseTex: Texture;

  private shadowRT: RenderTexture;
  private lightmapRT: RenderTexture;

  private readonly shadowBatchWrapper = new Container();
  private readonly shadowBatchContainer = new Container();
  private readonly silhouetteFilter: ColorMatrixFilter;
  private readonly shadowBlurFilter: BlurFilter;
  private readonly shadowDisplaySprite: Sprite;
  private readonly contactAoContainer = new Container();
  private readonly cloudShadowSprite: TilingSprite;

  private readonly lightBatchContainer = new Container();
  private readonly sunWashSprite: Sprite;
  private readonly lightmapSprite: Sprite;

  private readonly fireflyGfx = new Graphics();
  private readonly fireflies: Firefly[] = [];

  private readonly shadowPool: Sprite[] = [];
  private readonly contactPool: Sprite[] = [];
  private readonly lightPool: Sprite[] = [];

  private readonly scratchMatrix = new Matrix();
  private viewW = 480;
  private viewH = 270;
  private cloudDriftX = 0;
  private cloudDriftY = 0;
  private currentShadowHost: Container | null = null;

  constructor(app: Application, lightingLayer: Container, worldEffectsLayer: Container) {
    this.app = app;
    this.lightingLayer = lightingLayer;
    this.worldEffectsLayer = worldEffectsLayer;

    this.warmLightTex = createWarmLightTexture();
    this.sunWashTex = createSunWashTexture();
    this.contactEllipseTex = createContactEllipseTexture();
    this.cloudNoiseTex = createSeamlessCloudTexture();

    this.shadowRT = RenderTexture.create({
      width: this.viewW,
      height: this.viewH,
      scaleMode: 'linear',
      dynamic: true,
    });
    this.lightmapRT = RenderTexture.create({
      width: Math.max(1, Math.ceil(this.viewW * 0.5)),
      height: Math.max(1, Math.ceil(this.viewH * 0.5)),
      scaleMode: 'linear',
      dynamic: true,
    });

    // Exact premultiplied solid white silhouette (R=G=B=1, A=srcA)
    this.silhouetteFilter = new ColorMatrixFilter();
    this.silhouetteFilter.matrix = [
      0, 0, 0, 0, 1,
      0, 0, 0, 0, 1,
      0, 0, 0, 0, 1,
      0, 0, 0, 1, 0,
    ];
    this.shadowBlurFilter = new BlurFilter({
      strength: 1.35,
      quality: 2,
      resolution: 1,
      padding: 4,
    });
    this.shadowBatchWrapper.addChild(this.shadowBatchContainer);
    this.shadowBatchWrapper.filters = [this.silhouetteFilter, this.shadowBlurFilter];
    this.shadowBatchWrapper.filterArea = new Rectangle(0, 0, this.viewW, this.viewH);

    this.shadowDisplaySprite = new Sprite(this.shadowRT);
    this.shadowDisplaySprite.visible = false;

    this.cloudShadowSprite = new TilingSprite({
      texture: this.cloudNoiseTex,
      width: this.viewW,
      height: this.viewH,
    });
    this.cloudShadowSprite.tileScale.set(3.2, 2.2);
    this.cloudShadowSprite.tint = 0x162834;
    this.cloudShadowSprite.visible = false;

    this.sunWashSprite = new Sprite(this.sunWashTex);
    this.sunWashSprite.blendMode = 'add';
    this.sunWashSprite.visible = false;
    this.lightBatchContainer.addChild(this.sunWashSprite);

    this.lightmapSprite = new Sprite(this.lightmapRT);
    this.lightmapSprite.blendMode = 'multiply';
    this.lightmapSprite.width = this.viewW;
    this.lightmapSprite.height = this.viewH;
    this.lightingLayer.addChild(this.lightmapSprite);

    this.fireflyGfx.zIndex = 999990;
    this.worldEffectsLayer.addChild(this.fireflyGfx);

    for (let i = 0; i < 32; i++) {
      this.fireflies.push({
        x: (Math.random() - 0.5) * 480,
        y: (Math.random() - 0.5) * 270,
        vx: (Math.random() - 0.5) * 10,
        vy: (Math.random() - 0.5) * 7,
        phase: Math.random() * Math.PI * 2,
        speed: 1.6 + Math.random() * 1.8,
      });
    }
  }

  resize(viewW: number, viewH: number): void {
    const w = Math.max(64, Math.round(viewW));
    const h = Math.max(64, Math.round(viewH));
    if (w === this.viewW && h === this.viewH) return;
    this.viewW = w;
    this.viewH = h;
    this.shadowRT.resize(w, h);
    this.lightmapRT.resize(Math.max(1, Math.ceil(w * 0.5)), Math.max(1, Math.ceil(h * 0.5)));
    this.shadowBatchWrapper.filterArea = new Rectangle(0, 0, w, h);
    this.shadowDisplaySprite.width = w;
    this.shadowDisplaySprite.height = h;
    this.lightmapSprite.width = w;
    this.lightmapSprite.height = h;
    this.cloudShadowSprite.width = w;
    this.cloudShadowSprite.height = h;
  }

  attachToScene(shadowHost: Container, sceneMode: LightingSceneMode): void {
    this.currentShadowHost = shadowHost;
    this.cloudShadowSprite.visible = false;
    this.shadowDisplaySprite.visible = false;
    if (shadowHost !== this.cloudShadowSprite.parent) {
      shadowHost.addChildAt(this.cloudShadowSprite, 0);
    } else {
      shadowHost.setChildIndex(this.cloudShadowSprite, 0);
    }
    const idx1 = Math.min(1, shadowHost.children.length);
    if (shadowHost !== this.shadowDisplaySprite.parent) {
      shadowHost.addChildAt(this.shadowDisplaySprite, idx1);
    } else {
      shadowHost.setChildIndex(this.shadowDisplaySprite, Math.min(1, shadowHost.children.length - 1));
    }
    const idx2 = Math.min(2, shadowHost.children.length);
    if (shadowHost !== this.contactAoContainer.parent) {
      shadowHost.addChildAt(this.contactAoContainer, idx2);
    } else {
      shadowHost.setChildIndex(this.contactAoContainer, Math.min(2, shadowHost.children.length - 1));
    }
    this.fireflyGfx.visible = sceneMode === 'overworld';
  }

  private acquireShadowSprite(idx: number): Sprite {
    let spr = this.shadowPool[idx];
    if (!spr) {
      spr = new Sprite(Texture.EMPTY);
      this.shadowPool.push(spr);
      this.shadowBatchContainer.addChild(spr);
    }
    spr.visible = true;
    return spr;
  }

  private acquireContactSprite(idx: number): Sprite {
    let spr = this.contactPool[idx];
    if (!spr) {
      spr = new Sprite(this.contactEllipseTex);
      spr.anchor.set(0.5, 0.5);
      this.contactPool.push(spr);
      this.contactAoContainer.addChild(spr);
    }
    spr.visible = true;
    return spr;
  }

  private acquireLightSprite(idx: number): Sprite {
    let spr = this.lightPool[idx];
    if (!spr) {
      spr = new Sprite(this.warmLightTex);
      spr.anchor.set(0.5, 0.5);
      spr.blendMode = 'add';
      this.lightPool.push(spr);
      this.lightBatchContainer.addChild(spr);
    }
    spr.visible = true;
    return spr;
  }

  private computeLocalShadowVector(
    x: number,
    y: number,
    lights: readonly PointLightDesc[],
  ): { sx: number; sy: number } {
    let pushX = 0;
    let pushY = 0;
    let totalW = 0;
    for (let i = 0; i < lights.length; i++) {
      const l = lights[i];
      if (l.intensity < 0.08) continue;
      const dx = x - l.x;
      const dy = y - l.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 220 || dist < 1) continue;
      const w = (1 - dist / 220) * (1 - dist / 220) * l.intensity;
      pushX += (dx / dist) * w;
      pushY += (dy / dist) * w;
      totalW += w;
    }
    if (totalW < 0.02) return { sx: 0.24, sy: -0.24 };
    let nx = pushX / totalW;
    let ny = pushY / totalW;
    const len = Math.hypot(nx, ny);
    if (len < 0.05) return { sx: 0.24, sy: -0.24 };
    const targetLen = clamp(len * 0.72, 0.28, 0.72);
    nx = (nx / len) * targetLen;
    ny = (ny / len) * targetLen * 0.65;
    // Preserve 360-degree radial direction away from local torches/hearths while preventing degenerate flat shadows
    if (Math.abs(ny) < 0.16) ny = ny >= 0 ? 0.16 : -0.16;
    return { sx: nx, sy: ny };
  }

  renderFrame(params: RenderLightingParams): void {
    const {
      dt,
      elapsedSec,
      sceneMode,
      season,
      sunState,
      emissiveStrength,
      camX,
      camY,
      viewW,
      viewH,
      casterContainers,
      lights,
      villagerLanterns,
      ambientOverride,
    } = params;

    if (viewW !== this.viewW || viewH !== this.viewH) {
      this.resize(viewW, viewH);
    }

    const camLeft = Math.round(camX - viewW * 0.5);
    const camTop = Math.round(camY - viewH * 0.5);
    const exactCamLeft = camX - viewW * 0.5;
    const exactCamTop = camY - viewH * 0.5;

    const effectiveShadowAlpha = ambientOverride ? ambientOverride.shadowAlpha : sunState.shadowAlpha;
    const shadowColor = ambientOverride ? ambientOverride.shadowColor : sunState.shadowColor;
    const penumbra = ambientOverride ? ambientOverride.penumbra : sunState.penumbraSoftness;
    const ambientRgb = ambientOverride ? ambientOverride.ambientRgb : sunState.ambientRgb;

    // 1. Collect & project live model-based shadows + dynamic contact AO
    const cullLeft = camLeft - 170;
    const cullRight = camLeft + viewW + 170;
    const cullTop = camTop - 170;
    const cullBottom = camTop + viewH + 220;

    let shCount = 0;
    let aoCount = 0;

    const emitShadows = effectiveShadowAlpha > 0.01;
    for (let c = 0; c < casterContainers.length; c++) {
      const container = casterContainers[c];
      const children = container.children;
      for (let i = 0; i < children.length; i++) {
        const node = children[i];
        if (!(node instanceof Sprite)) continue;
        if (!node.visible || node.alpha < 0.08) continue;
        const tex = node.texture;
        if (!tex || tex === Texture.EMPTY) continue;

        const profile = spriteProfiles.get(node);
        if (profile?.kind === 'none') continue;

        const nx = node.x;
        const ny = node.y;
        if (nx < cullLeft || nx > cullRight || ny < cullTop || ny > cullBottom) continue;

        const texW = tex.frame.width;
        const texH = tex.frame.height;
        if (texW <= 2 || texH <= 2) continue;

        const flipSign = node.scale.x < 0 ? -1 : 1;
        const liftY = profile?.liftY ?? 0;

        // Dynamic elliptical Contact AO for moving entities / pickups
        if (!profile?.hasStaticContactAO) {
          const rx = profile?.contactRx ?? clamp(texW * 0.2, 6, 18);
          if (rx > 0.5) {
            const ry = profile?.contactRy ?? rx * 0.46;
            const ao = this.acquireContactSprite(aoCount++);
            ao.x = Math.round(nx);
            ao.y = Math.round(ny + liftY);
            ao.width = Math.round(rx * 2);
            ao.height = Math.round(ry * 2);
            const liftFade = clamp(1 - Math.abs(liftY) / 36, 0.25, 1);
            ao.alpha = (0.48 + effectiveShadowAlpha * 0.65) * liftFade * node.alpha;
          }
        }

        if (!emitShadows) continue;

        let sx: number;
        let sy: number;
        if (sceneMode === 'overworld') {
          const hScale = profile?.heightScale ?? 1;
          sx = sunState.shadowDx * hScale;
          sy = sunState.shadowDy * hScale;
        } else {
          const local = this.computeLocalShadowVector(nx, ny, lights);
          const hScale = profile?.heightScale ?? 0.85;
          sx = local.sx * hScale;
          sy = local.sy * hScale;
        }

        if (
          profile?.kind === 'building' &&
          profile.leftTex &&
          profile.rightTex &&
          profile.tipX !== undefined &&
          profile.tipY !== undefined &&
          profile.mL !== undefined &&
          profile.mR !== undefined
        ) {
          const tipLocalX = profile.tipX - node.anchor.x * texW;
          const tipLocalY = profile.tipY - node.anchor.y * texH;
          const tipScreenX = nx + tipLocalX * flipSign - camLeft;
          const tipScreenY = ny + tipLocalY - camTop;
          const tipAnchorY = profile.tipY / texH;

          // Left half pinned strictly to left wall ground slope (world slope does not negate on horizontal flip)
          const sL = this.acquireShadowSprite(shCount++);
          sL.texture = profile.leftTex;
          sL.anchor.set(1, tipAnchorY);
          const mL = profile.mL;
          this.scratchMatrix.set(flipSign + mL * sx, mL * (1 + sy), -sx, -sy, tipScreenX, tipScreenY);
          sL.setFromMatrix(this.scratchMatrix);
          sL.alpha = Math.min(1, node.alpha);

          // Right half pinned strictly to right wall ground slope
          const sR = this.acquireShadowSprite(shCount++);
          sR.texture = profile.rightTex;
          sR.anchor.set(0, tipAnchorY);
          const mR = profile.mR;
          this.scratchMatrix.set(flipSign + mR * sx, mR * (1 + sy), -sx, -sy, tipScreenX, tipScreenY);
          sR.setFromMatrix(this.scratchMatrix);
          sR.alpha = Math.min(1, node.alpha);
        } else if (profile?.kind === 'wall' && profile.wallSlope !== undefined && profile.wallBaseY !== undefined) {
          const sw = this.acquireShadowSprite(shCount++);
          sw.texture = tex;
          sw.anchor.set(node.anchor.x, profile.wallBaseY / texH);
          const baseScreenX = nx - camLeft;
          const baseScreenY = ny + (profile.wallBaseY - node.anchor.y * texH) - camTop;
          const m = profile.wallSlope;
          this.scratchMatrix.set(flipSign + m * sx, m * (1 + sy), -sx, -sy, baseScreenX, baseScreenY);
          sw.setFromMatrix(this.scratchMatrix);
          sw.alpha = Math.min(1, node.alpha);
        } else {
          const ss = this.acquireShadowSprite(shCount++);
          ss.texture = tex;
          ss.anchor.set(node.anchor.x, node.anchor.y);
          const baseScreenX = nx - camLeft + liftY * sx;
          const baseScreenY = ny - camTop + liftY + liftY * sy;
          this.scratchMatrix.set(flipSign, 0, -sx, -sy, baseScreenX, baseScreenY);
          ss.setFromMatrix(this.scratchMatrix);
          ss.alpha = Math.min(1, node.alpha);
        }
      }
    }

    // Hide unused pooled sprites
    for (let i = shCount; i < this.shadowPool.length; i++) this.shadowPool[i].visible = false;
    for (let i = aoCount; i < this.contactPool.length; i++) this.contactPool[i].visible = false;

    if (emitShadows && shCount > 0) {
      this.shadowBlurFilter.strength = 0.5 + penumbra * 0.55;
      this.app.renderer.render({
        container: this.shadowBatchWrapper,
        target: this.shadowRT,
        clear: true,
        clearColor: [0, 0, 0, 0],
      });
      this.shadowDisplaySprite.visible = true;
      this.shadowDisplaySprite.x = camLeft;
      this.shadowDisplaySprite.y = camTop;
      this.shadowDisplaySprite.width = viewW;
      this.shadowDisplaySprite.height = viewH;
      this.shadowDisplaySprite.tint = shadowColor;
      this.shadowDisplaySprite.alpha = effectiveShadowAlpha;
    } else {
      this.shadowDisplaySprite.visible = false;
    }

    // 2. Drifting seamless cloud shadows (overworld only)
    if (sceneMode === 'overworld' && sunState.cloudShadowAlpha > 0.005) {
      this.cloudDriftX = (this.cloudDriftX + dt * 13) % 1024;
      this.cloudDriftY = (this.cloudDriftY + dt * 4.5) % 1024;
      this.cloudShadowSprite.visible = true;
      this.cloudShadowSprite.x = camLeft;
      this.cloudShadowSprite.y = camTop;
      this.cloudShadowSprite.width = viewW;
      this.cloudShadowSprite.height = viewH;
      this.cloudShadowSprite.tilePosition.set(-camLeft + this.cloudDriftX, -camTop + this.cloudDriftY);
      this.cloudShadowSprite.alpha = sunState.cloudShadowAlpha;
    } else {
      this.cloudShadowSprite.visible = false;
    }

    // 3. Dusk/Night fireflies (Spring/Summer/Autumn overworld) + villager lantern sparks
    this.fireflyGfx.clear();
    const fireflyLights: PointLightDesc[] = [];
    const showFireflies = sceneMode === 'overworld' && season !== 'winter' && emissiveStrength > 0.32;
    if (showFireflies) {
      const fAlpha = clamp((emissiveStrength - 0.32) / 0.55, 0, 1);
      for (let i = 0; i < this.fireflies.length; i++) {
        const f = this.fireflies[i];
        f.x += (f.vx + Math.sin(elapsedSec * f.speed + f.phase) * 9) * dt;
        f.y += (f.vy + Math.cos(elapsedSec * (f.speed * 0.8) + f.phase) * 6) * dt;
        // Recycle smoothly inside visible viewport
        if (
          f.x < exactCamLeft - 24 ||
          f.x > exactCamLeft + viewW + 24 ||
          f.y < exactCamTop - 24 ||
          f.y > exactCamTop + viewH + 24
        ) {
          f.x = exactCamLeft + Math.random() * viewW;
          f.y = exactCamTop + Math.random() * viewH;
        }
        const pulse = 0.35 + 0.65 * Math.pow(0.5 + 0.5 * Math.sin(elapsedSec * f.speed * 1.4 + f.phase), 2);
        const a = fAlpha * pulse;
        const ix = Math.round(f.x);
        const iy = Math.round(f.y);
        this.fireflyGfx.rect(ix, iy, 1, 1).fill({ color: 0xf8fa96, alpha: a * 0.98 });
        if (pulse > 0.62) {
          this.fireflyGfx.rect(ix - 1, iy, 3, 1).fill({ color: 0xeab444, alpha: a * 0.35 });
          this.fireflyGfx.rect(ix, iy - 1, 1, 3).fill({ color: 0xeab444, alpha: a * 0.35 });
          if (i % 3 === 0) {
            fireflyLights.push({
              x: f.x,
              y: f.y,
              radius: 22,
              color: 0xf4f288,
              intensity: a * 0.24,
              squashY: 0.9,
            });
          }
        }
      }
    }

    if (sceneMode === 'overworld' && villagerLanterns.length > 0 && emissiveStrength > 0.3) {
      const lAlpha = clamp((emissiveStrength - 0.25) / 0.5, 0, 1);
      for (const vl of villagerLanterns) {
        const ix = Math.round(vl.x);
        const iy = Math.round(vl.y);
        const flick = vl.flicker ?? 1;
        this.fireflyGfx.rect(ix - 1, iy - 1, 3, 3).fill({ color: 0xeab444, alpha: lAlpha * 0.35 * flick });
        this.fireflyGfx.rect(ix, iy, 1, 1).fill({ color: 0xf5f2e0, alpha: lAlpha * 0.95 * flick });
      }
    }

    // 4. Half-resolution 2D Deferred Lightmap pass
    let lCount = 0;
    const addLightToBatch = (l: PointLightDesc) => {
      if (l.intensity <= 0.01 || l.radius <= 1) return;
      const sx = (l.x - exactCamLeft) * 0.5;
      const sy = (l.y - exactCamTop) * 0.5;
      const radHalf = l.radius * 0.5;
      const squashY = l.squashY ?? 0.78;
      if (
        sx + radHalf < 0 ||
        sx - radHalf > this.lightmapRT.width ||
        sy + radHalf * squashY < 0 ||
        sy - radHalf * squashY > this.lightmapRT.height
      ) {
        return;
      }
      const sp = this.acquireLightSprite(lCount++);
      sp.x = sx;
      sp.y = sy;
      sp.width = l.radius; // 2 * radHalf = l.radius
      sp.height = l.radius * squashY;
      sp.tint = l.color;
      sp.alpha = clamp(l.intensity, 0, 1.5);
    };

    for (let i = 0; i < lights.length; i++) addLightToBatch(lights[i]);
    for (let i = 0; i < fireflyLights.length; i++) addLightToBatch(fireflyLights[i]);
    for (let i = lCount; i < this.lightPool.length; i++) this.lightPool[i].visible = false;

    // Golden-hour directional sun wash along the sunlit horizon side
    if (sceneMode === 'overworld' && sunState.sunWashAlpha > 0.01) {
      const rw = this.lightmapRT.width;
      const rh = this.lightmapRT.height;
      this.sunWashSprite.visible = true;
      this.sunWashSprite.tint = rgb01ToHex(sunState.sunWashRgb);
      this.sunWashSprite.alpha = sunState.sunWashAlpha;
      this.sunWashSprite.height = rh;
      this.sunWashSprite.width = rw * 0.72;
      if (sunState.sunWashSide >= 0) {
        // Dawn: warm glow entering from East (right side)
        this.sunWashSprite.scale.x = -Math.abs(this.sunWashSprite.scale.x);
        this.sunWashSprite.x = rw;
        this.sunWashSprite.y = 0;
      } else {
        // Dusk: warm glow entering from West (left side)
        this.sunWashSprite.scale.x = Math.abs(this.sunWashSprite.scale.x);
        this.sunWashSprite.x = 0;
        this.sunWashSprite.y = 0;
      }
    } else {
      this.sunWashSprite.visible = false;
    }

    this.app.renderer.render({
      container: this.lightBatchContainer,
      target: this.lightmapRT,
      clear: true,
      clearColor: [ambientRgb[0], ambientRgb[1], ambientRgb[2], 1],
    });
    this.lightmapSprite.width = viewW;
    this.lightmapSprite.height = viewH;
  }

  getDebugHost(): Container | null {
    return this.currentShadowHost;
  }

  destroy(): void {
    this.shadowRT.destroy(true);
    this.lightmapRT.destroy(true);
    this.warmLightTex.destroy(true);
    this.sunWashTex.destroy(true);
    this.contactEllipseTex.destroy(true);
    this.cloudNoiseTex.destroy(true);
  }
}
