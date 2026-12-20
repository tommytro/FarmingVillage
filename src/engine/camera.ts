import type { Application, Container } from 'pixi.js';

/**
 * Art Bible v1.1 Integer Zoom Tiers (exact 16:9 integer scaling on 720p/1080p/1440p/4K)
 */
export type ZoomTier = 'closeup' | 'standard' | 'overview';

export const ZOOM_TIERS: Record<ZoomTier, { width: number; height: number; label: string }> = {
  closeup: { width: 480, height: 270, label: 'Close-Up (480×270)' },
  standard: { width: 640, height: 360, label: 'Standard (640×360)' },
  overview: { width: 960, height: 540, label: 'City View (960×540)' },
};

/**
 * Zero-Jitter Pixel-Art Smooth Camera:
 * Renders the canvas at the exact integer-scaled display size (viewW * scale x viewH * scale)
 * with nearest-neighbor sprites scaled by exact integer `scale`.
 * Every art pixel stays a razor-sharp `scale x scale` square (zero mixels/blur),
 * while camera & character motion pan smoothly 1 physical pixel at a time—completely
 * eliminating diagonal 3px/4px staircase judder!
 */
export class PixelCamera {
  tier: ZoomTier = 'closeup';
  x = 0;
  y = 0;
  scale = 1;

  private readonly app: Application;
  private readonly worldContainer: Container;
  private readonly worldGlowContainer: Container;
  private readonly lightingLayer: Container;
  private readonly weatherLayer: Container;
  private readonly canvas: HTMLCanvasElement;

  constructor(
    app: Application,
    worldContainer: Container,
    worldGlowContainer: Container,
    lightingLayer: Container,
    weatherLayer: Container,
  ) {
    this.app = app;
    this.worldContainer = worldContainer;
    this.worldGlowContainer = worldGlowContainer;
    this.lightingLayer = lightingLayer;
    this.weatherLayer = weatherLayer;
    this.canvas = app.canvas;
    window.addEventListener('resize', this.fitToWindow);
    this.applyTier('closeup');
  }

  get viewportWidth(): number {
    return ZOOM_TIERS[this.tier].width;
  }

  get viewportHeight(): number {
    return ZOOM_TIERS[this.tier].height;
  }

  applyTier(tier: ZoomTier): void {
    this.tier = tier;
    this.fitToWindow();
  }

  /**
   * Computes the largest exact integer display scale fitting the browser window,
   * resizes the PixiJS renderer to exact physical display pixels (viewW*scale x viewH*scale),
   * and applies exact integer scale to world & screen-effect containers.
   */
  fitToWindow = (): void => {
    const { width, height } = ZOOM_TIERS[this.tier];
    const maxScaleX = Math.floor(window.innerWidth / width);
    const maxScaleY = Math.floor(window.innerHeight / height);
    const cssScale = Math.max(1, Math.min(maxScaleX, maxScaleY));

    // Use at least 2x internal pixel resolution even in wide City View so camera panning stays smooth
    const renderScale = Math.max(2, cssScale);
    this.scale = renderScale;

    const pxW = width * renderScale;
    const pxH = height * renderScale;
    this.app.renderer.resize(pxW, pxH);

    this.canvas.style.width = `${width * cssScale}px`;
    this.canvas.style.height = `${height * cssScale}px`;

    this.worldContainer.scale.set(renderScale);
    this.worldGlowContainer.scale.set(renderScale);
    this.lightingLayer.scale.set(renderScale);
    this.weatherLayer.scale.set(renderScale);
    this.applyWorldTransform();
  };

  /** Smoothly tracks target in logical world coordinates with clean hamlet-bounds framing */
  follow(targetX: number, targetY: number, dt: number, instant = false): void {
    const { width, height } = ZOOM_TIERS[this.tier];

    // Full 20x20 hamlet bounds including cottage roof/chimney (-70) and bottom diorama skirt (+500)
    let clampedX = targetX;
    let clampedY = targetY;
    if (this.tier === 'overview') {
      // City View (960x540): frame the whole village cleanly without clipping cottage chimney or drifting into void
      clampedX = Math.max(-24, Math.min(24, targetX * 0.12));
      clampedY = 216 + Math.max(-12, Math.min(12, (targetY - 216) * 0.08));
    } else {
      const minX = -480 + width / 2 - 16;
      const maxX = 480 - width / 2 + 16;
      const minY = -72 + height / 2;
      const maxY = 506 - height / 2;
      clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, targetX)) : 0;
      clampedY = minY <= maxY ? Math.max(minY, Math.min(maxY, targetY)) : 216;
    }

    if (instant) {
      this.x = clampedX;
      this.y = clampedY;
    } else {
      const t = 1 - Math.exp(-10 * dt);
      this.x += (clampedX - this.x) * t;
      this.y += (clampedY - this.y) * t;
    }
    this.applyWorldTransform();
  }

  private applyWorldTransform(): void {
    const { width, height } = ZOOM_TIERS[this.tier];
    // Snap to exact integer physical canvas pixels (1/scale logical precision = silky smooth!)
    const wx = Math.round((width / 2 - this.x) * this.scale);
    const wy = Math.round((height / 2 - this.y) * this.scale);
    this.worldContainer.x = wx;
    this.worldContainer.y = wy;
    this.worldGlowContainer.x = wx;
    this.worldGlowContainer.y = wy;
  }

  destroy(): void {
    window.removeEventListener('resize', this.fitToWindow);
  }
}
