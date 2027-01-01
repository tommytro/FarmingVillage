import type { Application, Container } from 'pixi.js';

/**
 * Art Bible v1.1 Full-Viewport Adaptive Integer Zoom Tiers:
 * Picks exact integer pixel scale `S` from window height + target vertical logical height,
 * then dynamically expands logical width/height to fill 100% of ANY screen (4:3, 16:9, 21:9, 32:9+)
 * with zero black bars, zero stretching, and zero mixels.
 */
export type ZoomTier = 'closeup' | 'standard' | 'overview';

export const ZOOM_TIERS: Record<ZoomTier, { targetH: number; label: string }> = {
  closeup: { targetH: 270, label: 'Close-Up (~270p)' },
  standard: { targetH: 360, label: 'Standard (~360p)' },
  overview: { targetH: 540, label: 'Overview (~540p)' },
};

export interface CameraBounds {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export class PixelCamera {
  tier: ZoomTier = 'closeup';
  x = 0;
  y = 0;
  scale = 2;
  viewportWidth = 480;
  viewportHeight = 270;

  private readonly app: Application;
  private readonly worldContainer: Container;
  private readonly worldGlowContainer: Container;
  private readonly lightingLayer: Container;
  private readonly weatherLayer: Container;
  private readonly canvas: HTMLCanvasElement;
  private readonly onResizeCallback?: (viewW: number, viewH: number) => void;
  private bounds: CameraBounds | null = null;
  private shakeTimer = 0;
  private shakeDuration = 0;
  private shakeIntensity = 0;
  private shakeDirX = 0;
  private shakeDirY = 0;
  private shakeOffsetX = 0;
  private shakeOffsetY = 0;
  private shakePhase = 0;

  constructor(
    app: Application,
    worldContainer: Container,
    worldGlowContainer: Container,
    lightingLayer: Container,
    weatherLayer: Container,
    onResize?: (viewW: number, viewH: number) => void,
  ) {
    this.app = app;
    this.worldContainer = worldContainer;
    this.worldGlowContainer = worldGlowContainer;
    this.lightingLayer = lightingLayer;
    this.weatherLayer = weatherLayer;
    this.canvas = app.canvas;
    this.onResizeCallback = onResize;
    window.addEventListener('resize', this.fitToWindow);
    this.applyTier('closeup');
  }

  setWorldBounds(bounds: CameraBounds): void {
    this.bounds = bounds;
    this.applyWorldTransform();
  }

  applyTier(tier: ZoomTier): void {
    this.tier = tier;
    this.fitToWindow();
  }

  /**
   * Computes exact integer art pixel scale from the current window height,
   * then fills 100% of the browser window at any aspect ratio (4:3, 16:9, 21:9, 32:9+)
   * with razor-sharp SxS square art pixels and smooth physical-pixel camera panning.
   */
  fitToWindow = (): void => {
    const { targetH } = ZOOM_TIERS[this.tier];
    const winW = Math.max(320, window.innerWidth);
    const winH = Math.max(200, window.innerHeight);

    // Exact integer CSS pixel scale anchored to vertical density
    const cssScale = Math.max(1, Math.round(winH / targetH));
    // Always keep at least 2x internal canvas resolution so diagonal camera panning is silky smooth
    const renderScale = Math.max(2, cssScale);

    const viewW = Math.ceil(winW / cssScale);
    const viewH = Math.ceil(winH / cssScale);

    this.scale = renderScale;
    this.viewportWidth = viewW;
    this.viewportHeight = viewH;

    this.app.renderer.resize(viewW * renderScale, viewH * renderScale);

    // Fill 100% of the viewport cleanly (CSS pixels = viewW*cssScale x viewH*cssScale >= winW x winH)
    this.canvas.style.width = `${viewW * cssScale}px`;
    this.canvas.style.height = `${viewH * cssScale}px`;

    this.worldContainer.scale.set(renderScale);
    this.worldGlowContainer.scale.set(renderScale);
    this.lightingLayer.scale.set(renderScale);
    this.weatherLayer.scale.set(renderScale);

    this.onResizeCallback?.(viewW, viewH);
    this.applyWorldTransform();
  };

  /** Triggers a subtle damped directional micro-shake snapped cleanly to physical art pixels */
  addShake(intensityPx: number, durationSec = 0.12, dirX = 0, dirY = 0): void {
    const capped = Math.min(4.0, Math.max(0, intensityPx));
    if (capped <= 0 || durationSec <= 0) return;
    if (this.shakeTimer <= 0 || capped >= this.shakeIntensity * 0.8) {
      this.shakeIntensity = capped;
      this.shakeDuration = durationSec;
      this.shakeTimer = durationSec;
      const len = Math.hypot(dirX, dirY);
      this.shakeDirX = len > 0.001 ? dirX / len : 0;
      this.shakeDirY = len > 0.001 ? dirY / len : 0;
      this.shakePhase = 0;
    }
  }

  /** Smoothly tracks target in logical world coordinates, clamped safely inside forested world bounds */
  follow(targetX: number, targetY: number, dt: number, instant = false): void {
    let clampedX = targetX;
    let clampedY = targetY;

    if (this.bounds) {
      const halfW = this.viewportWidth / 2;
      const halfH = this.viewportHeight / 2;
      const loX = this.bounds.minX + halfW;
      const hiX = this.bounds.maxX - halfW;
      const loY = this.bounds.minY + halfH;
      const hiY = this.bounds.maxY - halfH;

      clampedX = loX <= hiX ? Math.max(loX, Math.min(hiX, targetX)) : (this.bounds.minX + this.bounds.maxX) / 2;
      clampedY = loY <= hiY ? Math.max(loY, Math.min(hiY, targetY)) : (this.bounds.minY + this.bounds.maxY) / 2;
    }

    if (instant) {
      this.x = clampedX;
      this.y = clampedY;
    } else {
      const t = 1 - Math.exp(-10 * dt);
      this.x += (clampedX - this.x) * t;
      this.y += (clampedY - this.y) * t;
    }

    if (this.shakeTimer > 0) {
      this.shakeTimer = Math.max(0, this.shakeTimer - dt);
      this.shakePhase += dt * 58;
      const ratio = this.shakeDuration > 0 ? this.shakeTimer / this.shakeDuration : 0;
      const decay = ratio * ratio;
      const amp = this.shakeIntensity * decay;
      const oscA = Math.sin(this.shakePhase);
      const oscB = Math.cos(this.shakePhase * 1.43);
      if (this.shakeDirX !== 0 || this.shakeDirY !== 0) {
        const px = -this.shakeDirY;
        const py = this.shakeDirX;
        this.shakeOffsetX = (this.shakeDirX * oscA + px * oscB * 0.45) * amp;
        this.shakeOffsetY = (this.shakeDirY * oscA + py * oscB * 0.45) * amp;
      } else {
        this.shakeOffsetX = oscA * amp;
        this.shakeOffsetY = oscB * amp * 0.8;
      }
    } else {
      this.shakeOffsetX = 0;
      this.shakeOffsetY = 0;
    }

    this.applyWorldTransform();
  }

  /** Converts browser client mouse coordinates into exact logical isometric world pixel coordinates */
  clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const logicalX = ((clientX - rect.left) / Math.max(1, rect.width)) * this.viewportWidth;
    const logicalY = ((clientY - rect.top) / Math.max(1, rect.height)) * this.viewportHeight;
    return {
      x: logicalX - this.viewportWidth / 2 + this.x,
      y: logicalY - this.viewportHeight / 2 + this.y,
    };
  }

  private applyWorldTransform(): void {
    const wx = Math.round((this.viewportWidth / 2 - this.x + this.shakeOffsetX) * this.scale);
    const wy = Math.round((this.viewportHeight / 2 - this.y + this.shakeOffsetY) * this.scale);
    this.worldContainer.x = wx;
    this.worldContainer.y = wy;
    this.worldGlowContainer.x = wx;
    this.worldGlowContainer.y = wy;
  }

  destroy(): void {
    window.removeEventListener('resize', this.fitToWindow);
  }
}
