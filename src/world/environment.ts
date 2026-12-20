import { Container, Graphics } from 'pixi.js';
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
  dawn: { tint: 0xd8a898, alpha: 0.22, emissive: 0.45 },
  day: { tint: 0xffffff, alpha: 0.0, emissive: 0.0 },
  dusk: { tint: 0x6b4a68, alpha: 0.44, emissive: 0.88 },
  night: { tint: 0x1e2848, alpha: 0.68, emissive: 1.0 },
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
 * Handles Day/Night color grading, emissive light strength, 1x pixel weather particles,
 * and cozy cottage chimney smoke.
 */
export class EnvironmentSystem {
  timeHours = 12.5; // 0..24
  autoCycle = false;
  weather: WeatherKind = 'clear';
  emissiveStrength = 0;

  readonly lightingOverlay = new Graphics();
  readonly weatherLayer = new Graphics();
  readonly smokeLayer = new Graphics();

  private particles: WeatherParticle[] = [];
  private puffs: SmokePuff[] = [];
  private smokeTimer = 0;

  constructor(screenRoot: Container, worldEffectsRoot: Container) {
    this.lightingOverlay.blendMode = 'multiply';
    screenRoot.addChild(this.lightingOverlay);
    screenRoot.addChild(this.weatherLayer);
    worldEffectsRoot.addChild(this.smokeLayer);
    this.seedParticles(960, 540);
  }

  setTimePreset(preset: TimePreset): void {
    this.autoCycle = false;
    this.timeHours = PRESET_HOURS[preset];
  }

  setWeather(weather: WeatherKind): void {
    this.weather = weather;
    this.seedParticles(960, 540);
  }

  getFormattedTime(): string {
    const h = Math.floor(this.timeHours) % 24;
    const m = Math.floor((this.timeHours % 1) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private seedParticles(w: number, h: number): void {
    this.particles = [];
    const count = this.weather === 'rain' ? 140 : this.weather === 'snow' ? 110 : 0;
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
    // Keyframes: 0=night, 5=night, 7=dawn, 9.5=day, 16.5=day, 19=dusk, 21.5=night, 24=night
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
    chimneyX: number,
    chimneyY: number,
  ): void {
    if (this.autoCycle) {
      // 1 full day = ~72 seconds in prototype preview mode
      this.timeHours = (this.timeHours + dt * 0.33) % 24;
    }

    const grade = this.computeLightingGrade();
    let tint = grade.tint;
    let alpha = grade.alpha;
    let emissive = grade.emissive;

    // Weather ambient shift (cool overcast/rain cloud cover without milky haze)
    if (this.weather === 'overcast' || this.weather === 'rain') {
      const cloudWeight = this.weather === 'rain' ? 0.32 : 0.2;
      tint = lerpColor(tint, 0x6f8096, cloudWeight);
      alpha = Math.min(0.76, alpha + (this.weather === 'rain' ? 0.2 : 0.12));
      emissive = Math.max(emissive, this.weather === 'rain' ? 0.35 : 0.15);
    } else if (this.weather === 'snow') {
      tint = lerpColor(tint, 0x8ea4bc, 0.16);
      alpha = Math.min(0.72, alpha + 0.08);
    }

    this.emissiveStrength = emissive;

    // Draw screen-space multiply ambient lighting grade
    this.lightingOverlay.clear();
    if (alpha > 0.01) {
      this.lightingOverlay.rect(0, 0, viewW, viewH).fill({ color: tint, alpha });
    }

    // Draw crisp 1x logical pixel weather streaks / snow flakes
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

        const ix = Math.round(p.x);
        const iy = Math.round(p.y);
        for (let k = 0; k < p.len; k++) {
          this.weatherLayer
            .rect(ix - Math.floor(k * 0.25), iy + k, 1, 1)
            .fill({ color: 0xb8d4e0, alpha: 0.58 });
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

        this.weatherLayer
          .rect(Math.round(p.x), Math.round(p.y), 1, 1)
          .fill({ color: 0xe8f0f2, alpha: 0.88 });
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
