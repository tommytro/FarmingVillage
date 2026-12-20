import type { Application, Container } from 'pixi.js';

/**
 * Art Bible v1.0 Integer Zoom Tiers (all exact 16:9 integer divisors of 1080p & 4K)
 */
export type ZoomTier = 'closeup' | 'standard' | 'overview';

export const ZOOM_TIERS: Record<ZoomTier, { width: number; height: number; label: string }> = {
  closeup: { width: 320, height: 180, label: 'Close-Up (320×180)' },
  standard: { width: 480, height: 270, label: 'Standard (480×270)' },
  overview: { width: 960, height: 540, label: 'City View (960×540)' },
};

export class PixelCamera {
  tier: ZoomTier = 'standard';
  x = 0;
  y = 0;

  private readonly app: Application;
  private readonly worldContainer: Container;
  private readonly canvas: HTMLCanvasElement;

  constructor(app: Application, worldContainer: Container) {
    this.app = app;
    this.worldContainer = worldContainer;
    this.canvas = app.canvas;
    window.addEventListener('resize', this.fitToWindow);
    this.applyTier('standard');
  }

  get viewportWidth(): number {
    return ZOOM_TIERS[this.tier].width;
  }

  get viewportHeight(): number {
    return ZOOM_TIERS[this.tier].height;
  }

  applyTier(tier: ZoomTier): void {
    this.tier = tier;
    const { width, height } = ZOOM_TIERS[tier];
    this.app.renderer.resize(width, height);
    this.fitToWindow();
  }

  /**
   * Scales the canvas CSS dimensions to the largest exact integer multiple that fits the viewport.
   * Zero fractional scaling = zero shimmer or uneven pixel widths!
   */
  fitToWindow = (): void => {
    const { width, height } = ZOOM_TIERS[this.tier];
    const maxScaleX = Math.floor(window.innerWidth / width);
    const maxScaleY = Math.floor(window.innerHeight / height);
    const scale = Math.max(1, Math.min(maxScaleX, maxScaleY));
    this.canvas.style.width = `${width * scale}px`;
    this.canvas.style.height = `${height * scale}px`;
  };

  /** Smoothly tracks target in world-pixel coordinates, snapped to integer pixels on render */
  follow(targetX: number, targetY: number, dt: number, instant = false): void {
    if (instant) {
      this.x = targetX;
      this.y = targetY;
    } else {
      const t = 1 - Math.exp(-8.5 * dt);
      this.x += (targetX - this.x) * t;
      this.y += (targetY - this.y) * t;
    }
    const { width, height } = ZOOM_TIERS[this.tier];
    this.worldContainer.x = Math.round(width / 2 - this.x);
    this.worldContainer.y = Math.round(height / 2 - this.y);
  }

  destroy(): void {
    window.removeEventListener('resize', this.fitToWindow);
  }
}
