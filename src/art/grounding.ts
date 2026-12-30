import { Texture } from 'pixi.js';
import { PALETTE, remapColor, SEASON_DECIDUOUS_MAP, SEASON_GRASS_MAP, type Season } from '../engine/palette';
import { hash2D } from '../engine/pixelCanvas';

export type GroundFootprintShape =
  | {
      kind: 'poly';
      /** 2D ground-plane vertices in raw PNG pixel coords */
      pts: Array<[number, number]>;
      /** Optional crop box of sprite pixels that belong to this sub-object (for multi-part sprites like campBench!) */
      sourceBox?: { x0: number; y0: number; x1: number; y1: number };
      /** Override contact occlusion opacity (default 148) */
      fillAlpha?: number;
      /** Skip sun extrusion for tiny ground pins/stakes (contact AO only) */
      contactOnly?: boolean;
    }
  | {
      kind: 'ellipse';
      cx: number;
      cy: number;
      rx: number;
      ry: number;
      sourceBox?: { x0: number; y0: number; x1: number; y1: number };
      fillAlpha?: number;
      contactOnly?: boolean;
    };

export interface GroundShadowBuildOpts {
  /**
   * 'grounded': Structures, furniture, rocks, logs, bushes. Uses explicit 2.5D ground `footprints`
   *             when provided (solving raised benches, tables, carts, overhanging handles & multi-part props!),
   *             or automatic Lower Convex Hull of the sprite's grounded base for single-body props.
   * 'canopy':   Tall narrow-trunk trees & characters whose upper mass hangs above a single ground socket.
   */
  mode: 'grounded' | 'canopy';
  /** Upper-left sun horizontal cast factor per pixel of height (consistent 2:1 Highland sun!) */
  sunDx?: number;
  /** Upper-left sun vertical cast factor per pixel of height (true 2:1 isometric SE slope!) */
  sunDy?: number;
  /** Cap shadow projection height so tall roofs/trees stay grounded and readable */
  maxCastHeight?: number;
  /**
   * South-anchored stepped ground-shadow depth (in vertical pixels extending SOUTH below the sprite's
   * true bottom contour, flowing smoothly SE without spilling awkwardly onto the lit upper-left side!).
   */
  southShadowDepth?: number;
  /** Explicit ground-plane footprints in raw PNG pixels (ideal for raised legs, benches, tents, campfires!) */
  footprints?: GroundFootprintShape[];
  /** For 'canopy' mode: exact grounded trunk/boots socket in raw PNG pixel coords */
  trunkCx?: number;
  trunkCy?: number;
  trunkRx?: number;
  trunkRy?: number;
  /** Optional canopy shadow ellipse radii on the ground for tall trees */
  canopyRx?: number;
  canopyRy?: number;
  canopyOffsetX?: number;
  canopyOffsetY?: number;
}

export interface GroundShadowAsset {
  /** Rigid 1:1 ground-plane Contact AO & under-object occlusion (NEVER skews/detaches from base!) */
  contactTexture: Texture;
  /** Directional upper-left sun Cast Shadow projected onto the 2:1 ground plane */
  castTexture: Texture;
  /** Pivot inside both textures aligning directly to the sprite's (anchorX, anchorY) world point */
  pivotX: number;
  pivotY: number;
}

function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function getSeasonalGrassPalette(season: Season, onMoss: boolean): {
  root: [number, number, number];
  dark: [number, number, number];
  mid: [number, number, number];
  tip: [number, number, number];
} {
  if (onMoss) {
    const m = SEASON_DECIDUOUS_MAP[season];
    return {
      root: hexToRgb(remapColor(PALETTE.pineDark, m)),
      dark: hexToRgb(remapColor(PALETTE.pineMid, m)),
      mid: hexToRgb(remapColor(PALETTE.leafMid, m)),
      tip: hexToRgb(remapColor(PALETTE.leafLight, m)),
    };
  }
  const g = SEASON_GRASS_MAP[season];
  return {
    root: hexToRgb(remapColor(PALETTE.grassDark, g)),
    dark: hexToRgb(remapColor(PALETTE.grassMid, g)),
    mid: hexToRgb(remapColor(PALETTE.grassBase, g)),
    tip: hexToRgb(remapColor(PALETTE.grassLight, g)),
  };
}

function alphaBufferToShadowTexture(buf: Uint8Array, w: number, h: number, r: number, g: number, b: number): Texture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  for (let i = 0; i < buf.length; i++) {
    const a = buf[i];
    if (a === 0) continue;
    const p = i * 4;
    d[p] = r;
    d[p + 1] = g;
    d[p + 2] = b;
    d[p + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'nearest';
  return tex;
}

function pointInPoly(px: number, py: number, pts: Array<[number, number]>): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const [xi, yi] = pts[i];
    const [xj, yj] = pts[j];
    const intersect = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-6) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

function distToPolyBoundary(px: number, py: number, pts: Array<[number, number]>): number {
  let best = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const d = distToSegment(px, py, pts[j][0], pts[j][1], pts[i][0], pts[i][1]);
    if (d < best) best = d;
  }
  return best;
}

/**
 * Computes the Lower Convex Hull (maximum-Y envelope in screen coords) of grounded sprite pixels.
 * Bridges small concavities cleanly so logs, boulders, crates, and bushes have continuous ground lines!
 */
function computeLowerGroundEnvelope(
  src: Uint8ClampedArray,
  w: number,
  h: number,
): { colBottom: Int16Array; groundY: Float32Array; minX: number; maxX: number } {
  const colBottom = new Int16Array(w).fill(-1);
  const pts: Array<[number, number]> = [];
  let minX = w;
  let maxX = -1;

  for (let x = 0; x < w; x++) {
    let by = -1;
    for (let y = h - 1; y >= 0; y--) {
      if (src[(y * w + x) * 4 + 3] > 128) {
        by = y;
        break;
      }
    }
    colBottom[x] = by;
    if (by < 0) continue;
    // Skip thin overhanging air pixels (e.g. a floating handle/branch tip < 3px thick)
    let solidNear = 0;
    for (let dy = 0; dy <= 5 && by - dy >= 0; dy++) {
      if (src[((by - dy) * w + x) * 4 + 3] > 128) solidNear++;
    }
    if (solidNear >= 3 && by >= h * 0.4) {
      pts.push([x, by]);
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
    }
  }

  const groundY = new Float32Array(w).fill(-1);
  if (pts.length === 0) return { colBottom, groundY, minX, maxX };

  // Build lower-screen convex hull (maximize Y as X increases)
  const hull: Array<[number, number]> = [];
  for (const p of pts) {
    while (hull.length >= 2) {
      const a = hull[hull.length - 2];
      const b = hull[hull.length - 1];
      // Cross product <= 0 in screen coords (Y-down) means b lies ABOVE segment a->p -> pop b!
      const cross = (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
      if (cross <= 0) {
        hull.pop();
      } else {
        break;
      }
    }
    hull.push(p);
  }

  // Linearly interpolate groundY across hull segments
  for (let i = 0; i < hull.length - 1; i++) {
    const [x0, y0] = hull[i];
    const [x1, y1] = hull[i + 1];
    const span = Math.max(1, x1 - x0);
    for (let x = x0; x <= x1; x++) {
      const t = (x - x0) / span;
      groundY[x] = y0 + (y1 - y0) * t;
    }
  }
  if (hull.length === 1) {
    groundY[hull[0][0]] = hull[0][1];
  }
  return { colBottom, groundY, minX, maxX };
}

/**
 * Generates TWO cleanly separated 1x pixel shadow textures for any 2:1 isometric sprite:
 * 1. `contactTexture`: Deep, crisp Contact AO + full under-object ground occlusion (beneath raised
 *    benches, tables, tent floors, firepits, rocks, and logs — ZERO floating gaps!).
 * 2. `castTexture`: True 2.5D upper-left sunlight cast shadow projected down onto each object's true
 *    ground plane along a unified 2:1 SE sun ray!
 */
export function buildGroundShadowAsset(
  img: HTMLImageElement,
  anchorX: number,
  anchorY: number,
  opts: GroundShadowBuildOpts,
): GroundShadowAsset {
  const w = img.width;
  const h = img.height;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) throw new Error('Canvas 2D unavailable');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(img, 0, 0);
  const src = sctx.getImageData(0, 0, w, h).data;

  const sunDx = opts.sunDx ?? 0.42;
  const sunDy = opts.sunDy ?? 0.21;
  const maxH = opts.maxCastHeight ?? 52;

  const padLeft = 10;
  const padTop = 10;
  const padRight = Math.ceil(maxH * Math.abs(sunDx)) + 30;
  const padBottom = Math.ceil(maxH * Math.abs(sunDy)) + 26;

  const outW = w + padLeft + padRight;
  const outH = h + padTop + padBottom;

  const contactBuf = new Uint8Array(outW * outH);
  const castBuf = new Uint8Array(outW * outH);

  const plotMax = (buf: Uint8Array, px: number, py: number, a: number) => {
    const ix = Math.round(px);
    const iy = Math.round(py);
    if (ix < 0 || iy < 0 || ix >= outW || iy >= outH) return;
    const idx = iy * outW + ix;
    if (a > buf[idx]) buf[idx] = a;
  };

  if (opts.mode === 'grounded' && opts.footprints && opts.footprints.length > 0) {
    // Explicit 2.5D Ground-Plane Footprints (supports multi-part props like campBench, raised planks, tents, campfires!)
    for (const fp of opts.footprints) {
      const fillAlpha = fp.fillAlpha ?? 148;
      // Track footprint's ground-contact bottom Y & center Y per column for accurate 2.5D sun projection
      const fpBottomY = new Float32Array(w).fill(-1);
      const fpTopY = new Float32Array(w).fill(h);
      let fpMinX = w;
      let fpMaxX = -1;
      let fpAvgY = 0;
      let fpCount = 0;

      if (fp.kind === 'poly') {
        let bx0 = w,
          by0 = h,
          bx1 = 0,
          by1 = 0;
        for (const [px, py] of fp.pts) {
          if (px < bx0) bx0 = px;
          if (py < by0) by0 = py;
          if (px > bx1) bx1 = px;
          if (py > by1) by1 = py;
        }
        for (let py = Math.floor(by0) - 4; py <= Math.ceil(by1) + 4; py++) {
          for (let px = Math.floor(bx0) - 4; px <= Math.ceil(bx1) + 4; px++) {
            const inside = pointInPoly(px + 0.5, py + 0.5, fp.pts);
            if (inside) {
              plotMax(contactBuf, padLeft + px, padTop + py, fillAlpha);
              if (px >= 0 && px < w) {
                if (py > fpBottomY[px]) fpBottomY[px] = py;
                if (py < fpTopY[px]) fpTopY[px] = py;
                if (px < fpMinX) fpMinX = px;
                if (px > fpMaxX) fpMaxX = px;
                fpAvgY += py;
                fpCount++;
              }
            } else {
              const dist = distToPolyBoundary(px + 0.5, py + 0.5, fp.pts);
              if (dist <= 2.6) {
                const rimA = dist <= 1.1 ? Math.round(fillAlpha * 0.78) : dist <= 1.9 ? Math.round(fillAlpha * 0.48) : Math.round(fillAlpha * 0.24);
                plotMax(contactBuf, padLeft + px, padTop + py, rimA);
              }
            }
          }
        }
      } else {
        // Ellipse footprint (e.g., campfire stone ring, tent stakes, chopping stump)
        const { cx, cy, rx, ry } = fp;
        for (let py = Math.floor(cy - ry) - 3; py <= Math.ceil(cy + ry) + 3; py++) {
          for (let px = Math.floor(cx - rx) - 3; px <= Math.ceil(cx + rx) + 3; px++) {
            const d = Math.hypot((px - cx) / rx, (py - cy) / ry);
            if (d <= 1.0) {
              const a = d < 0.72 ? fillAlpha : Math.round(fillAlpha * 0.82);
              plotMax(contactBuf, padLeft + px, padTop + py, a);
              if (px >= 0 && px < w) {
                if (py > fpBottomY[px]) fpBottomY[px] = py;
                if (py < fpTopY[px]) fpTopY[px] = py;
                if (px < fpMinX) fpMinX = px;
                if (px > fpMaxX) fpMaxX = px;
                fpAvgY += py;
                fpCount++;
              }
            } else if (d <= 1.24) {
              const rimA = d <= 1.12 ? Math.round(fillAlpha * 0.55) : Math.round(fillAlpha * 0.26);
              plotMax(contactBuf, padLeft + px, padTop + py, rimA);
            }
          }
        }
      }

      if (fp.contactOnly || fpCount === 0) continue;
      fpAvgY /= fpCount;

      // Project sprite pixels belonging to this sub-object down onto its true 2.5D ground plane!
      const sx0 = fp.sourceBox ? Math.max(0, fp.sourceBox.x0) : 0;
      const sy0 = fp.sourceBox ? Math.max(0, fp.sourceBox.y0) : 0;
      const sx1 = fp.sourceBox ? Math.min(w - 1, fp.sourceBox.x1) : w - 1;
      const sy1 = fp.sourceBox ? Math.min(h - 1, fp.sourceBox.y1) : h - 1;

      for (let x = sx0; x <= sx1; x++) {
        // Clamp column x to nearest valid footprint ground plane (handles overhanging axe handles / eaves cleanly!)
        const clampedX = Math.max(fpMinX, Math.min(fpMaxX, x));
        const gy = fpBottomY[clampedX] >= 0 ? fpBottomY[clampedX] : fpAvgY;

        for (let y = sy0; y <= sy1; y++) {
          if (src[(y * w + x) * 4 + 3] <= 128) continue;
          const hAbove = gy - y;
          if (hAbove < 0 || hAbove > maxH) continue;
          const t = hAbove / Math.max(1, maxH);
          const px = padLeft + x + hAbove * sunDx;
          const py = padTop + gy + hAbove * sunDy;
          const a = Math.round(98 * (1 - t * 0.3));
          plotMax(castBuf, px, py, a);
          plotMax(castBuf, px, py + 1, Math.round(a * 0.85));
          plotMax(castBuf, px + 1, py, Math.round(a * 0.85));
        }
      }
    }
  } else if (opts.mode === 'grounded') {
    // Automatic Lower Convex Hull Ground Plane (cleanly bridges small gaps on boulders, logs, crates, bushes!)
    const { colBottom, groundY, minX, maxX } = computeLowerGroundEnvelope(src, w, h);
    const southDepth = opts.southShadowDepth ?? 4;

    // 1. South-Anchored Stepped Ground-Contact Shadow Skirt:
    // Hugs the sprite's true bottom contour and drops cleanly SOUTH (+dy = 1..southDepth px BELOW the sprite!)
    // and gently SE (+dx), with ZERO awkward dark ear spilling onto the sunlit upper-left (-dx) side!
    if (maxX >= minX) {
      for (let x = minX; x <= maxX; x++) {
        const by = colBottom[x];
        const gy = groundY[x] >= 0 ? groundY[x] : by;
        if (gy < 0) continue;

        // Fill any small underside concavity between sprite bottom & ground hull
        if (by >= 0 && gy > by) {
          for (let fy = 0; fy <= Math.round(gy - by); fy++) {
            plotMax(contactBuf, padLeft + x, padTop + by + fy, 175);
          }
        }

        // Taper smoothly at the very left/right silhouette tips so the South shadow curves organically under the base!
        const edgeDistL = x - minX;
        const edgeDistR = maxX - x;
        const tipTaper = Math.min(1, Math.min(edgeDistL, edgeDistR) / 5);
        const localDepth = Math.max(2, Math.round(southDepth * (0.48 + 0.52 * tipTaper)));

        const baseGx = padLeft + x;
        const baseGy = padTop + gy;

        // Core seam right at the bottom outline (y = gy) + stepped drop directly SOUTH (+dy = 1..localDepth)
        plotMax(contactBuf, baseGx, baseGy, 192);
        for (let dy = 1; dy <= localDepth; dy++) {
          const frac = dy / localDepth;
          // 3 crisp stepped pixel-art shadow bands extending cleanly SOUTH underneath the sprite!
          const a = frac <= 0.42 ? 178 : frac <= 0.76 ? 124 : 64;
          // Slight SE drift (+0.45px per vertical px) follows upper-left Highland sunlight while covering the entire South edge!
          const driftX = Math.round(dy * 0.45);
          plotMax(contactBuf, baseGx + driftX, baseGy + dy, a);
          if (driftX > 0) {
            plotMax(contactBuf, baseGx + driftX - 1, baseGy + dy, Math.round(a * 0.92));
          }
          // Keep South-center broad and connected (never pinholed on steep curved rock bases)
          plotMax(contactBuf, baseGx, baseGy + dy, Math.round(a * (dy <= 2 ? 0.96 : 0.82)));
        }
      }
    }

    // 2. Project every opaque pixel from its true height above the lower ground hull along the 2:1 SE sun ray!
    const castPeak = southDepth >= 5 ? 112 : 98;
    if (maxX >= minX) {
      for (let x = 0; x < w; x++) {
        const clampedX = Math.max(minX, Math.min(maxX, x));
        const gy = groundY[clampedX];
        if (gy < 0) continue;
        for (let y = 0; y < h; y++) {
          if (src[(y * w + x) * 4 + 3] <= 128) continue;
          const hAbove = gy - y;
          if (hAbove < 0 || hAbove > maxH) continue;
          const t = hAbove / Math.max(1, maxH);
          const sx = padLeft + x + hAbove * sunDx;
          const sy = padTop + gy + hAbove * sunDy;
          const a = Math.round(castPeak * (1 - t * 0.28));
          plotMax(castBuf, sx, sy, a);
          plotMax(castBuf, sx, sy + 1, Math.round(a * 0.85));
          plotMax(castBuf, sx + 1, sy, Math.round(a * 0.85));
        }
      }
    }
  } else {
    // 'canopy' mode (Tall trees & walking characters): ground contact sits strictly at trunk/boots socket,
    // while upper silhouette projects smoothly down-right across the 2:1 ground plane!
    const tcx = opts.trunkCx ?? w * anchorX;
    const tcy = opts.trunkCy ?? h * anchorY;
    const trx = opts.trunkRx ?? 10;
    const try_ = opts.trunkRy ?? 5;

    const aoCx = padLeft + tcx;
    const aoCy = padTop + tcy + 1;
    const aoRx = trx + 4;
    const aoRy = try_ + 2.5;
    for (let py = Math.floor(aoCy - aoRy); py <= Math.ceil(aoCy + aoRy); py++) {
      for (let px = Math.floor(aoCx - aoRx); px <= Math.ceil(aoCx + aoRx); px++) {
        const d = Math.hypot((px - aoCx) / aoRx, (py - aoCy) / aoRy);
        if (d > 1) continue;
        const a = d < 0.55 ? 168 : d < 0.82 ? 122 : 66;
        plotMax(contactBuf, px, py, a);
      }
    }

    for (let y = 0; y < h; y++) {
      const hAbove = Math.max(0, tcy - y);
      if (hAbove > maxH) continue;
      const t = hAbove / Math.max(1, maxH);
      const dx = hAbove * sunDx;
      const dy = hAbove * sunDy;
      const a = Math.round(88 * (1 - t * 0.28));
      for (let x = 0; x < w; x++) {
        if (src[(y * w + x) * 4 + 3] <= 128) continue;
        const relX = x - tcx;
        const sx = padLeft + tcx + relX * 0.92 + dx;
        const sy = padTop + tcy + (y - tcy) * 0.14 + dy;
        plotMax(castBuf, sx, sy, a);
      }
    }

    if (opts.canopyRx && opts.canopyRy) {
      const ccx = padLeft + tcx + (opts.canopyOffsetX ?? 12);
      const ccy = padTop + tcy + (opts.canopyOffsetY ?? 2);
      for (let py = Math.floor(ccy - opts.canopyRy); py <= Math.ceil(ccy + opts.canopyRy); py++) {
        for (let px = Math.floor(ccx - opts.canopyRx); px <= Math.ceil(ccx + opts.canopyRx); px++) {
          const d = Math.hypot((px - ccx) / opts.canopyRx, (py - ccy) / opts.canopyRy);
          if (d > 1) continue;
          const a = d < 0.62 ? 88 : d < 0.86 ? 64 : 36;
          plotMax(castBuf, px, py, a);
        }
      }
    }
  }

  // Deep Highland forest-slate shadow (#122020) keeps sunlit grass rich shaded pine and sand warm shaded earth.
  // Cast shadows are now projected live from real sprite silhouettes onto the unified GPU shadow buffer.
  const contactTexture = alphaBufferToShadowTexture(contactBuf, outW, outH, 16, 30, 28);
  const castTexture = Texture.EMPTY;

  return {
    contactTexture,
    castTexture,
    pivotX: Math.round(padLeft + w * anchorX),
    pivotY: Math.round(padTop + h * anchorY),
  };
}

/**
 * Generates a crisp, pixel-accurate **Foreground Grass Fringe** that rises up 2–5px IN FRONT OF
 * a grounded sprite's true bottom contour — ONLY on columns where the terrain underneath is grass/moss!
 */
export function buildPropGrassFringeTexture(
  img: HTMLImageElement,
  anchorX: number,
  anchorY: number,
  worldBaseX: number,
  worldBaseY: number,
  season: Season,
  seed: number,
  sampleGround: (worldX: number, worldY: number) => 'grass' | 'moss' | 'dirt' | 'stones',
  opts: { density?: number; trunkCenterX?: number; trunkHalfWidth?: number } = {},
): Texture | null {
  const w = img.width;
  const h = img.height;
  const srcCanvas = document.createElement('canvas');
  srcCanvas.width = w;
  srcCanvas.height = h;
  const sctx = srcCanvas.getContext('2d');
  if (!sctx) throw new Error('Canvas 2D unavailable');
  sctx.imageSmoothingEnabled = false;
  sctx.drawImage(img, 0, 0);
  const src = sctx.getImageData(0, 0, w, h).data;

  let lowestY = 0;
  const colBottom = new Int16Array(w).fill(-1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (src[(y * w + x) * 4 + 3] > 128) {
        if (y > lowestY) lowestY = y;
        colBottom[x] = y;
      }
    }
  }
  if (lowestY <= 0) return null;

  const topLeftX = worldBaseX - w * anchorX;
  const topLeftY = worldBaseY - h * anchorY;
  const density = opts.density ?? 1.0;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h + 2;
  const octx = outCanvas.getContext('2d');
  if (!octx) throw new Error('Canvas 2D unavailable');
  const outImg = octx.createImageData(w, h + 2);
  const od = outImg.data;

  const setPx = (px: number, py: number, rgb: [number, number, number], alpha = 255) => {
    if (px < 0 || py < 0 || px >= w || py >= h + 2) return;
    const i = (py * w + px) * 4;
    od[i] = rgb[0];
    od[i + 1] = rgb[1];
    od[i + 2] = rgb[2];
    od[i + 3] = alpha;
  };

  let drawnBlades = 0;
  const grassCols = getSeasonalGrassPalette(season, false);
  const mossCols = getSeasonalGrassPalette(season, true);

  const isColumnGrounded = (cx: number): boolean => {
    const by = colBottom[cx];
    if (by < 0) return false;
    if (opts.trunkCenterX !== undefined && opts.trunkHalfWidth !== undefined) {
      return Math.abs(cx - opts.trunkCenterX) <= opts.trunkHalfWidth && lowestY - by <= 10;
    }
    let solidNear = 0;
    for (let dy = 0; dy <= 5 && by - dy >= 0; dy++) {
      if (src[((by - dy) * w + cx) * 4 + 3] > 128) solidNear++;
    }
    return solidNear >= 3 && by >= h * 0.42;
  };

  let x = 2;
  while (x < w - 2) {
    if (!isColumnGrounded(x)) {
      x += 2;
      continue;
    }
    const by = colBottom[x];
    const wx = topLeftX + x;
    const wy = topLeftY + by;
    const gKind = sampleGround(wx, wy);
    if (gKind !== 'grass' && gKind !== 'moss') {
      x += 3;
      continue;
    }

    const roll = hash2D(Math.floor(wx) + seed, Math.floor(wy) + seed * 3, 733);
    if (roll > 0.56 * density) {
      x += 2 + Math.floor(hash2D(x, seed, 911) * 3);
      continue;
    }

    const pal = gKind === 'moss' ? mossCols : grassCols;
    const tuftWidth = 3 + Math.floor(hash2D(x, seed, 419) * 3);

    for (let dx = 0; dx < tuftWidth && x + dx < w - 1; dx++) {
      const cx = x + dx;
      if (!isColumnGrounded(cx)) continue;
      const cby = colBottom[cx];
      const cg = sampleGround(topLeftX + cx, topLeftY + cby);
      if (cg !== 'grass' && cg !== 'moss') continue;

      const bladeRoll = hash2D(cx + seed * 5, cby, 613);
      const isCenter = dx === Math.floor(tuftWidth / 2);
      const bladeH = isCenter
        ? 3 + (bladeRoll > 0.45 ? 1 : 0) + (bladeRoll > 0.82 ? 1 : 0)
        : 2 + (bladeRoll > 0.55 ? 1 : 0);

      const lean = dx === 0 ? -1 : dx === tuftWidth - 1 ? 1 : 0;

      setPx(cx, cby + 1, pal.root, 235);
      setPx(cx, cby, pal.dark, 255);

      for (let b = 1; b <= bladeH; b++) {
        const bx = cx + (b >= bladeH && bladeH >= 3 ? lean : 0);
        const py = cby - b;
        const isTip = b === bladeH;
        const col = isTip
          ? bladeRoll > 0.35
            ? pal.tip
            : pal.mid
          : b === 1
            ? pal.dark
            : pal.mid;
        setPx(bx, py, col, 255);
      }
      drawnBlades++;
    }

    x += tuftWidth + 3 + Math.floor(hash2D(x + seed, lowestY, 829) * 4);
  }

  if (drawnBlades === 0) return null;

  octx.putImageData(outImg, 0, 0);
  const tex = Texture.from(outCanvas);
  tex.source.scaleMode = 'nearest';
  return tex;
}

/**
 * Generates 4 crisp, tiny 1x pixel-art meadow grass tuft textures for Y-sorted interactive grass
 * across the sunlit clearing (rises in front of player boots & gently sways in the breeze!).
 */
export function buildMeadowGrassTuftTextures(season: Season, onMoss: boolean): Texture[] {
  const pal = getSeasonalGrassPalette(season, onMoss);

  const patterns: number[][][] = [
    [
      [0, 0, 4, 0, 0, 0, 0],
      [4, 0, 3, 0, 4, 0, 0],
      [0, 3, 3, 0, 3, 0, 4],
      [0, 2, 2, 3, 2, 3, 0],
      [0, 1, 2, 2, 2, 1, 0],
    ],
    [
      [0, 4, 0, 0, 4, 0],
      [0, 3, 0, 4, 3, 0],
      [4, 3, 3, 3, 2, 0],
      [0, 2, 2, 2, 1, 0],
    ],
    [
      [0, 0, 0, 4, 0, 0, 0, 0],
      [0, 4, 0, 3, 0, 4, 0, 0],
      [0, 3, 3, 3, 0, 3, 4, 0],
      [4, 2, 2, 2, 3, 2, 3, 0],
      [0, 1, 2, 2, 2, 1, 1, 0],
    ],
    [
      [0, 0, 4, 0, 0],
      [4, 0, 3, 0, 4],
      [0, 3, 2, 3, 0],
      [0, 1, 2, 1, 0],
    ],
  ];

  const colMap: Record<number, [number, number, number]> = {
    1: pal.root,
    2: pal.dark,
    3: pal.mid,
    4: pal.tip,
  };

  return patterns.map((grid) => {
    const h = grid.length;
    const w = grid[0].length;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D unavailable');
    const imgData = ctx.createImageData(w, h);
    const d = imgData.data;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const code = grid[y][x];
        if (code === 0) continue;
        const rgb = colMap[code];
        const i = (y * w + x) * 4;
        d[i] = rgb[0];
        d[i + 1] = rgb[1];
        d[i + 2] = rgb[2];
        d[i + 3] = code === 1 ? 225 : 255;
      }
    }
    ctx.putImageData(imgData, 0, 0);
    const tex = Texture.from(c);
    tex.source.scaleMode = 'nearest';
    return tex;
  });
}

/**
 * Generates a soft, organic 1x pixel-art dappled canopy shadow pool texture
 * for subtle sunlit woodland atmosphere around the clearing edges.
 */
export function buildCanopyDappleTexture(): Texture {
  const w = 128;
  const h = 64;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const cx = w / 2;
  const cy = h / 2;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dist = Math.hypot((x - cx) / 56, (y - cy) / 26);
      if (dist >= 1) continue;
      const n =
        Math.sin(x * 0.16 + y * 0.12) * 0.35 +
        Math.cos(x * 0.09 - y * 0.22) * 0.35 +
        0.5;
      const mask = (1 - dist * dist) * Math.max(0, Math.min(1, n));
      if (mask < 0.24) continue;
      const a = mask > 0.56 ? 48 : 28;
      const i = (y * w + x) * 4;
      d[i] = 22;
      d[i + 1] = 36;
      d[i + 2] = 38;
      d[i + 3] = a;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = Texture.from(c);
  tex.source.scaleMode = 'nearest';
  return tex;
}
