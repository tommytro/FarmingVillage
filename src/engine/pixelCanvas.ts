import { Texture } from 'pixi.js';

/**
 * Crisp 1x PixelBuffer helper for authoring strict Art-Bible pixel art
 * without sub-pixel anti-aliasing or mixels.
 */
export class PixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;
  readonly ctx: CanvasRenderingContext2D;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to create 2D canvas context');
    }
    ctx.imageSmoothingEnabled = false;
    this.ctx = ctx;
  }

  px(x: number, y: number, color: string, alpha = 1): void {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    if (ix < 0 || iy < 0 || ix >= this.width || iy >= this.height) return;
    if (alpha < 1) this.ctx.globalAlpha = alpha;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(ix, iy, 1, 1);
    if (alpha < 1) this.ctx.globalAlpha = 1;
  }

  rect(x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
    if (w <= 0 || h <= 0) return;
    if (alpha < 1) this.ctx.globalAlpha = alpha;
    this.ctx.fillStyle = color;
    this.ctx.fillRect(Math.floor(x), Math.floor(y), Math.floor(w), Math.floor(h));
    if (alpha < 1) this.ctx.globalAlpha = 1;
  }

  /** Draws a crisp Bresenham line */
  line(x0: number, y0: number, x1: number, y1: number, color: string): void {
    let ix0 = Math.round(x0);
    let iy0 = Math.round(y0);
    const ix1 = Math.round(x1);
    const iy1 = Math.round(y1);
    const dx = Math.abs(ix1 - ix0);
    const dy = Math.abs(iy1 - iy0);
    const sx = ix0 < ix1 ? 1 : -1;
    const sy = iy0 < iy1 ? 1 : -1;
    let err = dx - dy;

    while (true) {
      this.px(ix0, iy0, color);
      if (ix0 === ix1 && iy0 === iy1) break;
      const e2 = 2 * err;
      if (e2 > -dy) {
        err -= dy;
        ix0 += sx;
      }
      if (e2 < dx) {
        err += dx;
        iy0 += sy;
      }
    }
  }

  /** Filled pixel ellipse */
  ellipse(cx: number, cy: number, rx: number, ry: number, color: string, alpha = 1): void {
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    if (alpha < 1) this.ctx.globalAlpha = alpha;
    this.ctx.fillStyle = color;
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          if (x >= 0 && y >= 0 && x < this.width && y < this.height) {
            this.ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    }
    if (alpha < 1) this.ctx.globalAlpha = 1;
  }

  /**
   * Draws an exact 2:1 pixel-art isometric diamond (default 48x24) centered at cx, starting at topY.
   * Rows follow the classic clean 2-pixel stair-step slope.
   */
  isoDiamond(
    cx: number,
    topY: number,
    fillAt: (lx: number, ly: number, isEdge: boolean) => string | null,
    tileH = 24,
  ): void {
    const halfH = tileH / 2;
    const halfW = tileH; // 2:1 ratio => width = 2 * tileH
    for (let dy = 0; dy < tileH; dy++) {
      const half = dy < halfH ? (dy + 1) * 2 : (tileH - dy) * 2;
      for (let dx = -half; dx < half; dx++) {
        const isEdge = dx === -half || dx === half - 1 || dx === -half + 1 || dx === half - 2;
        const color = fillAt(dx + halfW, dy, isEdge);
        if (color) {
          this.px(cx + dx, topY + dy, color);
        }
      }
    }
  }

  /**
   * Draws an ASCII pixel sprite grid using a character->hex lookup table.
   * '.' and ' ' are transparent.
   */
  drawGrid(ox: number, oy: number, rows: string[], legend: Record<string, string>): void {
    for (let y = 0; y < rows.length; y++) {
      const row = rows[y];
      for (let x = 0; x < row.length; x++) {
        const ch = row[x];
        if (ch === '.' || ch === ' ') continue;
        const col = legend[ch];
        if (col) {
          this.px(ox + x, oy + y, col);
        }
      }
    }
  }

  /** Returns a horizontally mirrored clone (used for SE->SW and NE->NW 4-diagonal sprites) */
  mirrorX(): PixelBuffer {
    const out = new PixelBuffer(this.width, this.height);
    out.ctx.save();
    out.ctx.translate(this.width, 0);
    out.ctx.scale(-1, 1);
    out.ctx.drawImage(this.canvas, 0, 0);
    out.ctx.restore();
    return out;
  }

  /** Converts this 1x buffer to a strict nearest-neighbor PixiJS texture */
  toTexture(): Texture {
    const tex = Texture.from(this.canvas);
    tex.source.scaleMode = 'nearest';
    return tex;
  }
}

/** Simple deterministic hash for reproducible grass tufts / pebble noise */
export function hash2D(x: number, y: number, seed = 0): number {
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) * 1274126177;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}
