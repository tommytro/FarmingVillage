import { Texture } from 'pixi.js';

export interface Rgba {
  r: number;
  g: number;
  b: number;
  a: number;
}

const hexCache = new Map<string, Rgba>();

export function parseHex(hex: string, alpha = 255): Rgba {
  const key = `${hex}:${alpha}`;
  const cached = hexCache.get(key);
  if (cached) return cached;
  const n = parseInt(hex.slice(1), 16);
  const rgba: Rgba = {
    r: (n >> 16) & 255,
    g: (n >> 8) & 255,
    b: n & 255,
    a: alpha,
  };
  hexCache.set(key, rgba);
  return rgba;
}

/**
 * Pure zero-DOM 1x RGBA pixel grid so character rigs can be rendered identically
 * in PixiJS (browser) AND verified/exported as PNGs in Node.js QA scripts.
 */
export class RgbaGrid {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }

  inBounds(x: number, y: number): boolean {
    return x >= 0 && y >= 0 && x < this.width && y < this.height;
  }

  getAlpha(x: number, y: number): number {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return 0;
    return this.data[(iy * this.width + ix) * 4 + 3];
  }

  /** Alpha-blends a single crisp integer pixel */
  px(x: number, y: number, hex: string, alpha = 1): void {
    const ix = Math.round(x);
    const iy = Math.round(y);
    if (!this.inBounds(ix, iy)) return;
    const c = parseHex(hex, Math.round(alpha * 255));
    const idx = (iy * this.width + ix) * 4;
    if (c.a >= 255) {
      this.data[idx] = c.r;
      this.data[idx + 1] = c.g;
      this.data[idx + 2] = c.b;
      this.data[idx + 3] = 255;
      return;
    }
    const sa = c.a / 255;
    const da = this.data[idx + 3] / 255;
    const outA = sa + da * (1 - sa);
    if (outA <= 0) return;
    this.data[idx] = Math.round((c.r * sa + this.data[idx] * da * (1 - sa)) / outA);
    this.data[idx + 1] = Math.round((c.g * sa + this.data[idx + 1] * da * (1 - sa)) / outA);
    this.data[idx + 2] = Math.round((c.b * sa + this.data[idx + 2] * da * (1 - sa)) / outA);
    this.data[idx + 3] = Math.round(outA * 255);
  }

  rect(x: number, y: number, w: number, h: number, hex: string, alpha = 1): void {
    const x0 = Math.round(x);
    const y0 = Math.round(y);
    const iw = Math.round(w);
    const ih = Math.round(h);
    for (let dy = 0; dy < ih; dy++) {
      for (let dx = 0; dx < iw; dx++) {
        this.px(x0 + dx, y0 + dy, hex, alpha);
      }
    }
  }

  ellipse(cx: number, cy: number, rx: number, ry: number, hex: string, alpha = 1): void {
    if (rx <= 0 || ry <= 0) return;
    const minX = Math.floor(cx - rx);
    const maxX = Math.ceil(cx + rx);
    const minY = Math.floor(cy - ry);
    const maxY = Math.ceil(cy + ry);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const nx = (x - cx) / rx;
        const ny = (y - cy) / ry;
        if (nx * nx + ny * ny <= 1.0) {
          this.px(x, y, hex, alpha);
        }
      }
    }
  }

  /** Draws a crisp Bresenham pixel line */
  line(x0: number, y0: number, x1: number, y1: number, hex: string, alpha = 1): void {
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
      this.px(ix0, iy0, hex, alpha);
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

  /**
   * Draws a continuous, solid rounded pixel capsule from (x0, y0) to (x1, y1) with radius r.
   * Guarantees connected limbs with ZERO joint gaps at any pose angle!
   */
  capsule(
    x0: number,
    y0: number,
    x1: number,
    y1: number,
    radius: number,
    fillHex: string,
    shadeHex?: string,
    highlightHex?: string,
  ): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2));
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const cx = x0 + (x1 - x0) * t;
      const cy = y0 + (y1 - y0) * t;
      const minX = Math.floor(cx - radius);
      const maxX = Math.ceil(cx + radius);
      const minY = Math.floor(cy - radius);
      const maxY = Math.ceil(cy + radius);
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const dx = x - cx;
          const dy = y - cy;
          if (dx * dx + dy * dy <= radius * radius + 0.15) {
            let col = fillHex;
            if (highlightHex && dx <= -radius * 0.35 && dy <= 0.2) col = highlightHex;
            else if (shadeHex && (dx >= radius * 0.35 || dy >= radius * 0.45)) col = shadeHex;
            this.px(x, y, col);
          }
        }
      }
    }
  }

  /** Blits another RgbaGrid on top of this one */
  blit(src: RgbaGrid, ox = 0, oy = 0): void {
    const ix = Math.round(ox);
    const iy = Math.round(oy);
    for (let y = 0; y < src.height; y++) {
      for (let x = 0; x < src.width; x++) {
        const sIdx = (y * src.width + x) * 4;
        const a = src.data[sIdx + 3];
        if (a === 0) continue;
        const dx = ix + x;
        const dy = iy + y;
        if (!this.inBounds(dx, dy)) continue;
        const dIdx = (dy * this.width + dx) * 4;
        if (a === 255) {
          this.data[dIdx] = src.data[sIdx];
          this.data[dIdx + 1] = src.data[sIdx + 1];
          this.data[dIdx + 2] = src.data[sIdx + 2];
          this.data[dIdx + 3] = 255;
        } else {
          const sa = a / 255;
          const da = this.data[dIdx + 3] / 255;
          const outA = sa + da * (1 - sa);
          if (outA <= 0) continue;
          this.data[dIdx] = Math.round((src.data[sIdx] * sa + this.data[dIdx] * da * (1 - sa)) / outA);
          this.data[dIdx + 1] = Math.round((src.data[sIdx + 1] * sa + this.data[dIdx + 1] * da * (1 - sa)) / outA);
          this.data[dIdx + 2] = Math.round((src.data[sIdx + 2] * sa + this.data[dIdx + 2] * da * (1 - sa)) / outA);
          this.data[dIdx + 3] = Math.round(outA * 255);
        }
      }
    }
  }

  /**
   * Adds a crisp 1px outer pixel-art outline around all opaque pixels in this grid.
   * Uses 4-neighbor cardinal dilation so corners stay clean and organic (classic pixel-art contour!).
   */
  addOutline(outlineHex: string): void {
    const c = parseHex(outlineHex, 255);
    const toOutline: Array<[number, number]> = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.getAlpha(x, y) >= 200) continue;
        if (
          this.getAlpha(x - 1, y) >= 200 ||
          this.getAlpha(x + 1, y) >= 200 ||
          this.getAlpha(x, y - 1) >= 200 ||
          this.getAlpha(x, y + 1) >= 200
        ) {
          toOutline.push([x, y]);
        }
      }
    }
    for (const [x, y] of toOutline) {
      const idx = (y * this.width + x) * 4;
      this.data[idx] = c.r;
      this.data[idx + 1] = c.g;
      this.data[idx + 2] = c.b;
      this.data[idx + 3] = 255;
    }
  }

  mirrorX(): RgbaGrid {
    const out = new RgbaGrid(this.width, this.height);
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const sIdx = (y * this.width + x) * 4;
        const dIdx = (y * this.width + (this.width - 1 - x)) * 4;
        out.data[dIdx] = this.data[sIdx];
        out.data[dIdx + 1] = this.data[sIdx + 1];
        out.data[dIdx + 2] = this.data[sIdx + 2];
        out.data[dIdx + 3] = this.data[sIdx + 3];
      }
    }
    return out;
  }

  /** Counts opaque 8-connected components (used in QA to guarantee zero detached floating body parts!) */
  countConnectedIslands(): number {
    const visited = new Uint8Array(this.width * this.height);
    let islands = 0;
    const queue: number[] = [];

    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const idx = y * this.width + x;
        if (visited[idx] || this.data[idx * 4 + 3] < 200) continue;
        islands++;
        visited[idx] = 1;
        queue.push(idx);
        while (queue.length > 0) {
          const cur = queue.pop()!;
          const cx = cur % this.width;
          const cy = Math.floor(cur / this.width);
          for (let dy = -1; dy <= 1; dy++) {
            for (let dx = -1; dx <= 1; dx++) {
              const nx = cx + dx;
              const ny = cy + dy;
              if (nx < 0 || ny < 0 || nx >= this.width || ny >= this.height) continue;
              const nIdx = ny * this.width + nx;
              if (!visited[nIdx] && this.data[nIdx * 4 + 3] >= 200) {
                visited[nIdx] = 1;
                queue.push(nIdx);
              }
            }
          }
        }
      }
    }
    return islands;
  }

  /** Browser-only conversion to crisp nearest-neighbor PixiJS Texture */
  toTexture(): Texture {
    const canvas = document.createElement('canvas');
    canvas.width = this.width;
    canvas.height = this.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    ctx.imageSmoothingEnabled = false;
    const imgData = new ImageData(new Uint8ClampedArray(this.data), this.width, this.height);
    ctx.putImageData(imgData, 0, 0);
    const tex = Texture.from(canvas);
    tex.source.scaleMode = 'nearest';
    return tex;
  }
}
