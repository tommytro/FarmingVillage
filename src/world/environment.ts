import { Container, Graphics } from 'pixi.js';
import { screenToTile } from '../engine/iso';
import { PALETTE } from '../engine/palette';

export type TimePreset = 'dawn' | 'day' | 'dusk' | 'night';
export type WeatherKind = 'clear' | 'overcast' | 'rain' | 'snow';

interface WeatherParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  len: number;
}

interface RainSplash {
  wx: number;
  wy: number;
  age: number;
  life: number;
}

interface SmokePuff {
  x: number;
  y: number;
  age: number;
  life: number;
  vx: number;
}

interface LightingGrade {
  tint: number;
  alpha: number;
  emissive: number;
}

const TIME_GRADES: Record<TimePreset, LightingGrade> = {
  dawn: { tint: 0xd8a898, alpha: 0.24, emissive: 0.45 },
  day: { tint: 0xffffff, alpha: 0.0, emissive: 0.0 },
  dusk: { tint: 0x6b4a68, alpha: 0.48, emissive: 0.9 },
  night: { tint: 0x16203e, alpha: 0.74, emissive: 1.0 },
};

const PRESET_HOURS: Record<TimePreset, number> = {
  dawn: 6.5,
  day: 12.5,
  dusk: 18.75,
  night: 23.0,
};

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpColor(c1: number, c2: number, t: number): number {
  const r1 = (c1 >> 16) & 0xff;
  const g1 = (c1 >> 8) & 0xff;
  const b1 = c1 & 0xff;
  const r2 = (c2 >> 16) & 0xff;
  const g2 = (c2 >> 8) & 0xff;
  const b2 = c2 & 0xff;
  const r = Math.round(lerp(r1, r2, t));
  const g = Math.round(lerp(g1, g2, t));
  const b = Math.round(lerp(b1, b2, t));
  return (r << 16) | (g << 8) | b;
}

/**
 * Handles Day/Night color grading, emissive light strength, 1x pixel weather particles
 * clipped cleanly over the village island (with ground rain splashes), and cottage chimney smoke.
 */
export class EnvironmentSystem {
  timeHours = 12.5; // 0..24
  autoCycle = false;
  weather: WeatherKind = 'clear';
  emissiveStrength = 0;

  readonly lightingOverlay = new Graphics();
  readonly weatherLayer = new Graphics();
  readonly rainSplashLayer = new Graphics();
  readonly smokeLayer = new Graphics();

  private particles: WeatherParticle[] = [];
  private splashes: RainSplash[] = [];
  private puffs: SmokePuff[] = [];
  private smokeTimer = 0;
  private splashTimer = 0;
  private lastViewW = 480;
  private lastViewH = 270;

  constructor(lightingRoot: Container, weatherRoot: Container, worldEffectsRoot: Container) {
    this.lightingOverlay.blendMode = 'multiply';
    lightingRoot.addChild(this.lightingOverlay);
    weatherRoot.addChild(this.weatherLayer);
    worldEffectsRoot.addChild(this.rainSplashLayer);
    worldEffectsRoot.addChild(this.smokeLayer);
    this.seedParticles(480, 270);
  }

  setTimePreset(preset: TimePreset): void {
    this.autoCycle = false;
    this.timeHours = PRESET_HOURS[preset];
  }

  setWeather(weather: WeatherKind): void {
    this.weather = weather;
    this.splashes = [];
    this.seedParticles(this.lastViewW, this.lastViewH);
  }

  getFormattedTime(): string {
    const h = Math.floor(this.timeHours) % 24;
    const m = Math.floor((this.timeHours % 1) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private seedParticles(w: number, h: number): void {
    this.particles = [];
    const densityScale = Math.max(1, (w * h) / (480 * 270));
    const count =
      this.weather === 'rain'
        ? Math.round(90 * Math.sqrt(densityScale))
        : this.weather === 'snow'
          ? Math.round(75 * Math.sqrt(densityScale))
          : 0;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x: Math.random() * w,
        y: Math.random() * h,
        vx: this.weather === 'rain' ? -45 : -12 + Math.random() * 14,
        vy: this.weather === 'rain' ? 210 + Math.random() * 50 : 22 + Math.random() * 16,
        len: this.weather === 'rain' ? 5 + Math.floor(Math.random() * 3) : 1,
      });
    }
  }

  private computeLightingGrade(): LightingGrade {
    const h = ((this.timeHours % 24) + 24) % 24;
    const stops: Array<{ hour: number; grade: LightingGrade }> = [
      { hour: 0, grade: TIME_GRADES.night },
      { hour: 4.8, grade: TIME_GRADES.night },
      { hour: 6.8, grade: TIME_GRADES.dawn },
      { hour: 9.2, grade: TIME_GRADES.day },
      { hour: 16.5, grade: TIME_GRADES.day },
      { hour: 18.8, grade: TIME_GRADES.dusk },
      { hour: 21.2, grade: TIME_GRADES.night },
      { hour: 24, grade: TIME_GRADES.night },
    ];

    for (let i = 0; i < stops.length - 1; i++) {
      const a = stops[i];
      const b = stops[i + 1];
      if (h >= a.hour && h <= b.hour) {
        const t = (h - a.hour) / Math.max(0.001, b.hour - a.hour);
        return {
          tint: lerpColor(a.grade.tint, b.grade.tint, t),
          alpha: lerp(a.grade.alpha, b.grade.alpha, t),
          emissive: lerp(a.grade.emissive, b.grade.emissive, t),
        };
      }
    }
    return TIME_GRADES.day;
  }

  update(
    dt: number,
    viewW: number,
    viewH: number,
    camX: number,
    camY: number,
    chimneyX: number,
    chimneyY: number,
  ): void {
    if (viewW !== this.lastViewW || viewH !== this.lastViewH) {
      this.lastViewW = viewW;
      this.lastViewH = viewH;
      this.seedParticles(viewW, viewH);
    }

    if (this.autoCycle) {
      this.timeHours = (this.timeHours + dt * 0.33) % 24;
    }

    const grade = this.computeLightingGrade();
    let tint = grade.tint;
    let alpha = grade.alpha;
    let emissive = grade.emissive;

    // Weather ambient shift (cool overcast/rain cloud cover without milky haze)
    if (this.weather === 'overcast' || this.weather === 'rain') {
      const cloudWeight = this.weather === 'rain' ? 0.36 : 0.22;
      tint = lerpColor(tint, 0x62748c, cloudWeight);
      alpha = Math.min(0.78, alpha + (this.weather === 'rain' ? 0.26 : 0.14));
      emissive = Math.max(emissive, this.weather === 'rain' ? 0.38 : 0.16);
    } else if (this.weather === 'snow') {
      tint = lerpColor(tint, 0x8ea4bc, 0.16);
      alpha = Math.min(0.74, alpha + 0.08);
    }

    this.emissiveStrength = emissive;

    // Draw screen-space multiply ambient lighting grade
    this.lightingOverlay.clear();
    if (alpha > 0.01) {
      this.lightingOverlay.rect(0, 0, viewW, viewH).fill({ color: tint, alpha });
    }

    // Helper: check if screen particle lies cleanly over the 20x20 village island diamond
    const isOverIsland = (sx: number, sy: number): boolean => {
      const wx = sx - viewW / 2 + camX;
      const wy = sy - viewH / 2 + camY;
      const t = screenToTile(wx, wy + 8, 0);
      return t.x >= 0.0 && t.y >= 0.0 && t.x <= 20.0 && t.y <= 20.0;
    };

    // Draw crisp 1x logical pixel weather streaks / snow flakes clipped cleanly over the hamlet
    this.weatherLayer.clear();
    if (this.weather === 'rain') {
      for (const p of this.particles) {
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        if (p.y > viewH + 8) {
          p.y = -6;
          p.x = Math.random() * (viewW + 40);
        }
        if (p.x < -10) p.x += viewW + 20;
        if (!isOverIsland(p.x, p.y)) continue;

        const ix = Math.round(p.x);
        const iy = Math.round(p.y);
        for (let k = 0; k < p.len; k++) {
          this.weatherLayer
            .rect(ix - Math.floor(k * 0.25), iy + k, 1, 1)
            .fill({ color: 0xb8d4e0, alpha: 0.62 });
        }
      }
    } else if (this.weather === 'snow') {
      for (const p of this.particles) {
        p.x += (p.vx + Math.sin(p.y * 0.07) * 8) * dt;
        p.y += p.vy * dt;
        if (p.y > viewH + 4) {
          p.y = -3;
          p.x = Math.random() * viewW;
        }
        if (p.x < -4) p.x += viewW + 8;
        if (p.x > viewW + 4) p.x -= viewW + 8;
        if (!isOverIsland(p.x, p.y)) continue;

        this.weatherLayer
          .rect(Math.round(p.x), Math.round(p.y), 1, 1)
          .fill({ color: 0xe8f0f2, alpha: 0.88 });
      }
    }

    // Subtle 1x pixel ground rain splashes across the village during Rain
    this.rainSplashLayer.clear();
    if (this.weather === 'rain') {
      this.splashTimer += dt;
      while (this.splashTimer >= 0.035) {
        this.splashTimer -= 0.035;
        const rx = 1 + Math.random() * 18;
        const ry = 1 + Math.random() * 18;
        const wx = (rx - ry) * 24;
        const wy = (rx + ry) * 12;
        this.splashes.push({ wx, wy, age: 0, life: 0.24 });
      }
    }
    for (let i = this.splashes.length - 1; i >= 0; i--) {
      const sp = this.splashes[i];
      sp.age += dt;
      if (sp.age >= sp.life) {
        this.splashes.splice(i, 1);
        continue;
      }
      const prog = sp.age / sp.life;
      const sx = Math.round(sp.wx);
      const sy = Math.round(sp.wy);
      const a = (1 - prog) * 0.55;
      if (prog < 0.45) {
        this.rainSplashLayer.rect(sx, sy, 2, 1).fill({ color: 0xcbe2ec, alpha: a });
      } else {
        this.rainSplashLayer.rect(sx - 2, sy, 1, 1).fill({ color: 0xcbe2ec, alpha: a });
        this.rainSplashLayer.rect(sx + 2, sy, 1, 1).fill({ color: 0xcbe2ec, alpha: a });
        this.rainSplashLayer.rect(sx, sy - 1, 1, 1).fill({ color: 0xcbe2ec, alpha: a * 0.8 });
      }
    }

    // Cozy 1x pixel chimney smoke puffs rising gently from the Tier 1 Cottage
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.42) {
      this.smokeTimer = 0;
      this.puffs.push({
        x: chimneyX + (Math.random() - 0.5) * 2,
        y: chimneyY,
        age: 0,
        life: 2.2 + Math.random() * 0.8,
        vx: 4 + Math.random() * 3,
      });
    }

    this.smokeLayer.clear();
    for (let i = this.puffs.length - 1; i >= 0; i--) {
      const pf = this.puffs[i];
      pf.age += dt;
      if (pf.age >= pf.life) {
        this.puffs.splice(i, 1);
        continue;
      }
      pf.x += pf.vx * dt;
      pf.y -= 9.5 * dt;
      const t = pf.age / pf.life;
      const size = t < 0.35 ? 2 : t < 0.75 ? 3 : 2;
      const puffAlpha = (1 - t) * 0.55;
      this.smokeLayer
        .rect(Math.round(pf.x), Math.round(pf.y), size, size)
        .fill({ color: PALETTE.plasterLight, alpha: puffAlpha });
    }
  }
}
