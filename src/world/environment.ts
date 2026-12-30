import { Container, Graphics } from 'pixi.js';
import { PALETTE } from '../engine/palette';

export type TimePreset = 'dawn' | 'day' | 'dusk' | 'night';
export type WeatherKind = 'clear' | 'overcast' | 'rain' | 'snow';
export type DaySpeed = 1 | 4 | 16;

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
  isEmber: boolean;
}

/** Legacy compatibility alias retained for minimal call-site churn. */
export interface ShadowLightState {
  skewX: number;
  scaleY: number;
  alpha: number;
}

export interface SunLightState {
  /** Screen-pixel horizontal shadow cast offset per 1px sprite height above ground */
  shadowDx: number;
  /** Screen-pixel vertical shadow cast offset per 1px sprite height above ground */
  shadowDy: number;
  /** Unified cast-shadow buffer opacity (0..0.44); smoothly dips to 0 at sun<->moon crossover */
  shadowAlpha: number;
  /** Tinted shadow color (cool slate midday, plum-slate dawn/dusk, indigo night) */
  shadowColor: number;
  /** Softness factor 0..1 driving logical-res shadow penumbra blur */
  penumbraSoftness: number;
  /** 0..1 RGB sky ambient color used to clear the half-res deferred lightmap */
  ambientRgb: [number, number, number];
  /** Packed 24-bit hex of ambientRgb */
  ambientHex: number;
  /** Directional golden-hour sun-wash color (0..1 RGB) */
  sunWashRgb: [number, number, number];
  /** Directional golden-hour sun-wash opacity (0..0.28) */
  sunWashAlpha: number;
  /** +1 East/right edge at dawn, -1 West/left edge at dusk */
  sunWashSide: number;
  /** 0 at night, 1 at full daylight (drives cave exit arch & doorway spill) */
  daylightFactor: number;
  /** Drifting cloud-shadow intensity (0..0.18) */
  cloudShadowAlpha: number;
  /** True during moonlit hours (20:00..05:00) */
  isNight: boolean;
}

const PRESET_HOURS: Record<TimePreset, number> = {
  dawn: 6.25,
  day: 12.5,
  dusk: 18.65,
  night: 23.0,
};

const HOURS_PER_SECOND = 24 / 720; // 12 real minutes per 24h day at 1x

interface AmbientStop {
  hour: number;
  color: number;
  emissive: number;
  daylight: number;
}

const AMBIENT_STOPS: AmbientStop[] = [
  { hour: 0.0, color: 0x2c3a5c, emissive: 1.0, daylight: 0.0 },
  { hour: 4.5, color: 0x2c3a5c, emissive: 1.0, daylight: 0.0 },
  { hour: 5.3, color: 0x5c5a7e, emissive: 0.86, daylight: 0.12 },
  { hour: 6.3, color: 0xefb992, emissive: 0.42, daylight: 0.56 },
  { hour: 8.2, color: 0xfcf4e4, emissive: 0.05, daylight: 0.94 },
  { hour: 11.0, color: 0xffffff, emissive: 0.0, daylight: 1.0 },
  { hour: 15.5, color: 0xffffff, emissive: 0.0, daylight: 1.0 },
  { hour: 17.2, color: 0xffdfb2, emissive: 0.14, daylight: 0.86 },
  { hour: 18.6, color: 0xa66a78, emissive: 0.72, daylight: 0.36 },
  { hour: 19.6, color: 0x52466e, emissive: 0.92, daylight: 0.08 },
  { hour: 21.0, color: 0x2c3a5c, emissive: 1.0, daylight: 0.0 },
  { hour: 24.0, color: 0x2c3a5c, emissive: 1.0, daylight: 0.0 },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0 || 1e-6), 0, 1);
  return t * t * (3 - 2 * t);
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

function hexToRgb01(hex: number): [number, number, number] {
  return [((hex >> 16) & 0xff) / 255, ((hex >> 8) & 0xff) / 255, (hex & 0xff) / 255];
}

/**
 * Handles continuous astronomical Day/Night cycle, Sun/Moon directional shadow vectors,
 * sky ambient lightmap colors, golden-hour directional wash, full-viewport 1x pixel weather
 * (rain with ground splashes, winter snow), and rising campfire smoke + warm embers.
 */
export class EnvironmentSystem {
  timeHours = 9.5; // Crisp morning start; auto-cycles smoothly over 12 min/day
  autoCycle = true;
  daySpeed: DaySpeed = 1;
  weather: WeatherKind = 'clear';
  emissiveStrength = 0;

  readonly shadowState: ShadowLightState = { skewX: 0, scaleY: 1, alpha: 0.9 };
  readonly sunState: SunLightState = {
    shadowDx: 0.32,
    shadowDy: -0.28,
    shadowAlpha: 0.38,
    shadowColor: 0x14222c,
    penumbraSoftness: 0.35,
    ambientRgb: [1, 1, 1],
    ambientHex: 0xffffff,
    sunWashRgb: [1, 0.85, 0.65],
    sunWashAlpha: 0,
    sunWashSide: 1,
    daylightFactor: 1,
    cloudShadowAlpha: 0.08,
    isNight: false,
  };

  /** Kept as an empty display node for compatibility with existing scene graph setup. */
  readonly lightingOverlay = new Graphics();
  readonly weatherLayer = new Graphics();
  readonly rainSplashLayer = new Graphics();
  readonly smokeLayer = new Graphics();

  private particles: WeatherParticle[] = [];
  private splashes: RainSplash[] = [];
  private puffs: SmokePuff[] = [];
  private smokeTimer = 0;
  private emberTimer = 0;
  private splashTimer = 0;
  private lastViewW = 480;
  private lastViewH = 270;

  constructor(lightingRoot: Container, weatherRoot: Container, worldEffectsRoot: Container) {
    lightingRoot.addChild(this.lightingOverlay);
    weatherRoot.addChild(this.weatherLayer);
    worldEffectsRoot.addChild(this.rainSplashLayer);
    worldEffectsRoot.addChild(this.smokeLayer);
    this.seedParticles(480, 270);
    this.recomputeSunState();
  }

  setTimePreset(preset: TimePreset): void {
    this.autoCycle = false;
    this.timeHours = PRESET_HOURS[preset];
    this.recomputeSunState();
  }

  setDaySpeed(speed: DaySpeed): void {
    this.daySpeed = speed;
  }

  cycleDaySpeed(): DaySpeed {
    this.daySpeed = this.daySpeed === 1 ? 4 : this.daySpeed === 4 ? 16 : 1;
    this.autoCycle = true;
    return this.daySpeed;
  }

  setWeather(weather: WeatherKind): void {
    this.weather = weather;
    this.splashes = [];
    this.seedParticles(this.lastViewW, this.lastViewH);
    this.recomputeSunState();
  }

  getFormattedTime(): string {
    const h = Math.floor(this.timeHours) % 24;
    const m = Math.floor((this.timeHours % 1) * 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  isNightPhase(): boolean {
    return this.sunState.isNight;
  }

  getClosestTimePreset(): TimePreset | 'auto' {
    if (this.autoCycle) return 'auto';
    const h = ((this.timeHours % 24) + 24) % 24;
    if (h >= 5 && h < 9) return 'dawn';
    if (h >= 9 && h < 17) return 'day';
    if (h >= 17 && h < 21) return 'dusk';
    return 'night';
  }

  restoreState(timeHours: number, autoCycle: boolean, weather: WeatherKind): void {
    this.timeHours = ((timeHours % 24) + 24) % 24;
    this.autoCycle = autoCycle;
    this.setWeather(weather);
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

  private sampleAmbientStop(h: number): AmbientStop {
    for (let i = 0; i < AMBIENT_STOPS.length - 1; i++) {
      const a = AMBIENT_STOPS[i];
      const b = AMBIENT_STOPS[i + 1];
      if (h >= a.hour && h <= b.hour) {
        const t = (h - a.hour) / Math.max(0.001, b.hour - a.hour);
        const s = t * t * (3 - 2 * t);
        return {
          hour: h,
          color: lerpColor(a.color, b.color, s),
          emissive: lerp(a.emissive, b.emissive, s),
          daylight: lerp(a.daylight, b.daylight, s),
        };
      }
    }
    return AMBIENT_STOPS[5];
  }

  private recomputeSunState(): void {
    const h = ((this.timeHours % 24) + 24) % 24;
    const stop = this.sampleAmbientStop(h);

    let ambientHex = stop.color;
    let emissive = stop.emissive;
    let daylight = stop.daylight;

    // Continuous Sun (05:30..19:30) / Moon (20:00..05:00) arcs with zero-alpha crossover windows
    let shadowDx = 0.32;
    let shadowDy = 0.26;
    let shadowAlpha = 0;
    let shadowColor = 0x14222c;
    let penumbraSoftness = 0.32;
    let isNight = false;

    if (h >= 5.5 && h <= 19.5) {
      const u = (h - 5.5) / 14;
      const elev = Math.sin(u * Math.PI);
      const rawDirX = -Math.cos(u * Math.PI); // -1 at dawn -> 0 at noon -> +1 at dusk
      // Blend toward gentle upper-left midday bias matching the Art Bible Highland sun
      const dirX = lerp(rawDirX, rawDirX * 0.65 + 0.32, Math.pow(elev, 1.3));
      const len = lerp(1.22, 0.42, Math.pow(elev, 0.65));
      shadowDx = dirX * len;
      shadowDy = -lerp(0.24, 0.36, elev);
      // Smooth ramp-in (05:24..06:00) and ramp-out (19:00..19:36) so Dawn & Dusk cast dramatic full shadows
      const riseFade = smoothstep(5.4, 6.0, h);
      const setFade = 1 - smoothstep(19.0, 19.6, h);
      const noonBoost = lerp(0.45, 0.5, elev);
      shadowAlpha = noonBoost * riseFade * setFade;
      // Blend shadow tint: warm violet-slate at dawn/dusk, cool Highland slate at midday
      shadowColor = lerpColor(0x261c36, 0x14222c, smoothstep(0.08, 0.62, elev));
      penumbraSoftness = lerp(0.68, 0.24, elev);
      isNight = false;
    } else if (h >= 20.0 || h <= 5.0) {
      const uMoon = (h >= 20.0 ? h - 20.0 : h + 4.0) / 9.0;
      const elevMoon = Math.sin(uMoon * Math.PI);
      shadowDx = lerp(-0.78, 0.78, uMoon);
      shadowDy = -lerp(0.22, 0.3, elevMoon);
      const moonFade = smoothstep(0, 0.15, uMoon) * smoothstep(1, 0.85, uMoon);
      shadowAlpha = 0.26 * moonFade;
      shadowColor = 0x0b1224;
      penumbraSoftness = 0.8;
      isNight = true;
    } else {
      // Crossover dead-zones (05:00..05:30 & 19:30..20:00) — zero angle pop!
      shadowAlpha = 0;
      isNight = h >= 19.5;
    }

    // Golden-hour directional sun wash (East at dawn, West at dusk)
    let sunWashRgb: [number, number, number] = [1, 0.78, 0.52];
    let sunWashAlpha = 0;
    let sunWashSide = 1;
    if (h >= 5.2 && h <= 8.6) {
      const peak = Math.sin(clamp((h - 5.2) / 3.4, 0, 1) * Math.PI);
      sunWashRgb = [1.0, 0.76, 0.52];
      sunWashAlpha = peak * 0.24;
      sunWashSide = 1;
    } else if (h >= 16.6 && h <= 19.6) {
      const peak = Math.sin(clamp((h - 16.6) / 3.0, 0, 1) * Math.PI);
      sunWashRgb = [1.0, 0.64, 0.42];
      sunWashAlpha = peak * 0.26;
      sunWashSide = -1;
    }

    // Weather modulation (ambient tint, cloud shadows, cast shadow softening, emissive floor)
    let cloudShadowAlpha = (0.04 + daylight * 0.05) * (isNight ? 0.15 : 1);
    if (this.weather === 'overcast') {
      ambientHex = lerpColor(ambientHex, 0xb8c6d4, 0.28);
      emissive = Math.max(emissive, 0.14);
      shadowAlpha *= 0.5;
      penumbraSoftness = Math.min(1, penumbraSoftness + 0.35);
      sunWashAlpha *= 0.3;
      cloudShadowAlpha = 0.12 + daylight * 0.05;
    } else if (this.weather === 'rain') {
      ambientHex = lerpColor(ambientHex, 0x7e92aa, 0.42);
      emissive = Math.max(emissive, 0.32);
      shadowAlpha *= 0.34;
      penumbraSoftness = Math.min(1, penumbraSoftness + 0.45);
      sunWashAlpha *= 0.15;
      cloudShadowAlpha = 0.14 + daylight * 0.04;
    } else if (this.weather === 'snow') {
      ambientHex = lerpColor(ambientHex, 0xd6e2ee, 0.18);
      shadowAlpha *= 0.65;
      penumbraSoftness = Math.min(1, penumbraSoftness + 0.2);
      sunWashAlpha *= 0.55;
      cloudShadowAlpha = 0.07 + daylight * 0.04;
    }

    this.emissiveStrength = emissive;
    this.sunState.shadowDx = shadowDx;
    this.sunState.shadowDy = shadowDy;
    this.sunState.shadowAlpha = clamp(shadowAlpha, 0, 0.52);
    this.sunState.shadowColor = shadowColor;
    this.sunState.penumbraSoftness = penumbraSoftness;
    this.sunState.ambientHex = ambientHex;
    this.sunState.ambientRgb = hexToRgb01(ambientHex);
    this.sunState.sunWashRgb = sunWashRgb;
    this.sunState.sunWashAlpha = sunWashAlpha;
    this.sunState.sunWashSide = sunWashSide;
    this.sunState.daylightFactor = clamp(daylight, 0, 1);
    this.sunState.cloudShadowAlpha = clamp(cloudShadowAlpha, 0, 0.18);
    this.sunState.isNight = isNight;

    // Normalized legacy shadowState used by Contact AO alpha & dappled canopy intensity
    this.shadowState.skewX = clamp(shadowDx * 0.28, -0.35, 0.35);
    this.shadowState.scaleY = clamp(0.8 + shadowDy * 0.9, 0.72, 1.2);
    this.shadowState.alpha = clamp(0.35 + (this.sunState.shadowAlpha / 0.42) * 0.65, 0.28, 1);
  }

  update(
    dt: number,
    viewW: number,
    viewH: number,
    camX: number,
    camY: number,
    fireX: number,
    fireY: number,
  ): void {
    if (viewW !== this.lastViewW || viewH !== this.lastViewH) {
      this.lastViewW = viewW;
      this.lastViewH = viewH;
      this.seedParticles(viewW, viewH);
    }

    if (this.autoCycle) {
      this.timeHours = (this.timeHours + dt * HOURS_PER_SECOND * this.daySpeed) % 24;
    }

    this.recomputeSunState();

    // Full-viewport 1x logical pixel weather streaks / snow flakes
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

        this.weatherLayer
          .rect(Math.round(p.x), Math.round(p.y), 1, 1)
          .fill({ color: 0xe8f0f2, alpha: 0.88 });
      }
    }

    // Subtle 1x pixel rain ground splashes scattered across the visible camera clearing
    this.rainSplashLayer.clear();
    if (this.weather === 'rain') {
      this.splashTimer += dt;
      while (this.splashTimer >= 0.03) {
        this.splashTimer -= 0.03;
        this.splashes.push({
          wx: camX + (Math.random() - 0.5) * viewW,
          wy: camY + (Math.random() - 0.5) * viewH,
          age: 0,
          life: 0.24,
        });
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
      const a = (1 - prog) * 0.52;
      if (prog < 0.45) {
        this.rainSplashLayer.rect(sx, sy, 2, 1).fill({ color: 0xcbe2ec, alpha: a });
      } else {
        this.rainSplashLayer.rect(sx - 2, sy, 1, 1).fill({ color: 0xcbe2ec, alpha: a });
        this.rainSplashLayer.rect(sx + 2, sy, 1, 1).fill({ color: 0xcbe2ec, alpha: a });
        this.rainSplashLayer.rect(sx, sy - 1, 1, 1).fill({ color: 0xcbe2ec, alpha: a * 0.8 });
      }
    }

    // Cozy 1x pixel campfire smoke & glowing embers rising from the camp hearth
    this.smokeTimer += dt;
    if (this.smokeTimer >= 0.36) {
      this.smokeTimer = 0;
      this.puffs.push({
        x: fireX + (Math.random() - 0.5) * 4,
        y: fireY - 4,
        age: 0,
        life: 2.0 + Math.random() * 0.7,
        vx: 3 + Math.random() * 2.5,
        isEmber: false,
      });
    }
    this.emberTimer += dt;
    if (this.emberTimer >= 0.28) {
      this.emberTimer = 0;
      this.puffs.push({
        x: fireX + (Math.random() - 0.5) * 6,
        y: fireY,
        age: 0,
        life: 0.9 + Math.random() * 0.5,
        vx: (Math.random() - 0.35) * 8,
        isEmber: true,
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
      pf.x += (pf.vx + (pf.isEmber ? Math.sin(pf.age * 10) * 6 : 0)) * dt;
      pf.y -= (pf.isEmber ? 18 : 11) * dt;
      const t = pf.age / pf.life;
      if (pf.isEmber) {
        this.smokeLayer
          .rect(Math.round(pf.x), Math.round(pf.y), 1, 1)
          .fill({ color: t < 0.4 ? PALETTE.ivory : PALETTE.amberBase, alpha: (1 - t) * 0.9 });
      } else {
        const size = t < 0.35 ? 2 : t < 0.75 ? 3 : 2;
        this.smokeLayer
          .rect(Math.round(pf.x), Math.round(pf.y), size, size)
          .fill({ color: PALETTE.plasterLight, alpha: (1 - t) * 0.42 });
      }
    }
  }
}
