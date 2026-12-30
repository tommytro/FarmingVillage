import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildAllVillagerAnimSets, type VillagerStageAnimAtlas } from '../art/entityAnimations';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import type { FestivalManager } from '../sim/festivals';
import { getOrMeasureBuildingProfile, setSpriteShadowProfile, type PointLightDesc } from './lightingSystem';

function buildWarmLanternGlow(radius = 52): Texture {
  const size = radius * 2;
  const buf = new PixelBuffer(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot((x - radius) / radius, (y - radius) / (radius * 0.78));
      if (d >= 1) continue;
      const col = d < 0.28 ? PALETTE.ivory : PALETTE.amberBase;
      buf.px(x, y, col, Math.pow(1 - d, 1.9) * 0.45);
    }
  }
  return buf.toTexture();
}

/**
 * Renders the active Seasonal Festival Market Stall, 2 flanking Banner Poles with dusk/night glows,
 * and the traveling Festival Merchant directly on `world.objectLayer` & `world.glowLayer`.
 * All sprites come from palette-locked Clear-Sky Highland 40 PNGs (zero code-drawn world art!).
 */
export class FestivalRenderer {
  private readonly stallTex: Texture;
  private readonly bannerTex: Texture;
  private readonly glowTex: Texture;
  private readonly villagerAnims: VillagerStageAnimAtlas;
  private readonly stallSpr: Sprite;
  private readonly bannerLeftSpr: Sprite;
  private readonly bannerRightSpr: Sprite;
  private readonly merchantSpr: Sprite;
  private readonly glowLeft: Sprite;
  private readonly glowRight: Sprite;
  private readonly glowStall: Sprite;
  private readonly debugGfx = new Graphics();
  private hostLayer: Container;
  private glowLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container, glowLayer: Container) {
    this.hostLayer = hostLayer;
    this.glowLayer = glowLayer;

    this.stallTex = buildSpriteTextureFromImage(atlas.festivalStall, { groundContactAO: true });
    this.bannerTex = buildSpriteTextureFromImage(atlas.festivalBanner, { groundContactAO: true });
    this.glowTex = buildWarmLanternGlow(52);
    this.villagerAnims = buildAllVillagerAnimSets(atlas);

    this.stallSpr = new Sprite(this.stallTex);
    this.stallSpr.anchor.set(0.5, 0.88);
    setSpriteShadowProfile(this.stallSpr, {
      ...getOrMeasureBuildingProfile(this.stallTex, 'building'),
      hasStaticContactAO: false,
      contactRx: 26,
      contactRy: 12,
    });
    this.bannerLeftSpr = new Sprite(this.bannerTex);
    this.bannerLeftSpr.anchor.set(0.5, 0.92);
    setSpriteShadowProfile(this.bannerLeftSpr, { kind: 'standard', contactRx: 7, contactRy: 3.5 });
    this.bannerRightSpr = new Sprite(this.bannerTex);
    this.bannerRightSpr.anchor.set(0.5, 0.92);
    this.bannerRightSpr.scale.set(-1, 1);
    setSpriteShadowProfile(this.bannerRightSpr, { kind: 'standard', contactRx: 7, contactRy: 3.5 });

    this.merchantSpr = new Sprite(this.villagerAnims.adult.female.idle.SE[0]);
    this.merchantSpr.anchor.set(0.5, this.villagerAnims.adult.female.anchorY);
    setSpriteShadowProfile(this.merchantSpr, { kind: 'standard', contactRx: 9.5, contactRy: 4.5 });

    this.glowLeft = new Sprite(this.glowTex);
    this.glowRight = new Sprite(this.glowTex);
    this.glowStall = new Sprite(this.glowTex);
    for (const g of [this.glowLeft, this.glowRight, this.glowStall]) {
      g.anchor.set(0.5, 0.5);
      g.blendMode = 'add';
      g.visible = false;
    }

    this.debugGfx.zIndex = 999996;
    this.attachAll();
    this.setVisible(false);
  }

  private attachAll(): void {
    this.hostLayer.addChild(this.stallSpr, this.bannerLeftSpr, this.bannerRightSpr, this.merchantSpr, this.debugGfx);
    this.glowLayer.addChild(this.glowLeft, this.glowRight, this.glowStall);
  }

  reattachToLayer(hostLayer: Container, glowLayer: Container): void {
    this.hostLayer = hostLayer;
    this.glowLayer = glowLayer;
    this.attachAll();
  }

  private setVisible(v: boolean): void {
    this.stallSpr.visible = v;
    this.bannerLeftSpr.visible = v;
    this.bannerRightSpr.visible = v;
    this.merchantSpr.visible = v;
    this.glowLeft.visible = v;
    this.glowRight.visible = v;
    this.glowStall.visible = v;
  }

  getInteractTarget(
    festivals: FestivalManager,
    playerTx: number,
    playerTy: number,
  ): { tx: number; ty: number; label: string } | null {
    const def = festivals.getActiveDef();
    if (!def || !festivals.isActive) return null;
    const d = Math.hypot(playerTx - festivals.stallTx, playerTy - festivals.stallTy);
    if (d <= 2.95) {
      return {
        tx: festivals.stallTx,
        ty: festivals.stallTy,
        label: `Visit ${def.name} (${def.merchantName})`,
      };
    }
    return null;
  }

  sync(
    festivals: FestivalManager,
    timeSec: number,
    emissiveStrength: number,
    showDebugHitboxes: boolean,
    getElevationAt?: (tx: number, ty: number) => number,
  ): void {
    this.debugGfx.clear();
    const def = festivals.getActiveDef();
    if (!def || !festivals.isActive) {
      this.setVisible(false);
      return;
    }

    this.setVisible(true);
    const tx = festivals.stallTx;
    const ty = festivals.stallTy;
    const zStall = getElevationAt ? getElevationAt(tx, ty) : 0;
    const pStall = tileToScreen(tx, ty, zStall);
    this.stallSpr.x = Math.round(pStall.x);
    this.stallSpr.y = Math.round(pStall.y);
    this.stallSpr.zIndex = isoDepth(tx, ty, zStall, 22);

    const blTx = tx - 2.1;
    const blTy = ty + 0.6;
    const zBl = getElevationAt ? getElevationAt(blTx, blTy) : 0;
    const pBl = tileToScreen(blTx, blTy, zBl);
    this.bannerLeftSpr.x = Math.round(pBl.x);
    this.bannerLeftSpr.y = Math.round(pBl.y);
    this.bannerLeftSpr.zIndex = isoDepth(blTx, blTy, zBl, 18);
    this.bannerLeftSpr.tint = def.bannerTintHex;

    const brTx = tx + 2.1;
    const brTy = ty - 0.6;
    const zBr = getElevationAt ? getElevationAt(brTx, brTy) : 0;
    const pBr = tileToScreen(brTx, brTy, zBr);
    this.bannerRightSpr.x = Math.round(pBr.x);
    this.bannerRightSpr.y = Math.round(pBr.y);
    this.bannerRightSpr.zIndex = isoDepth(brTx, brTy, zBr, 18);
    this.bannerRightSpr.tint = def.bannerTintHex;

    const mTx = tx + 0.8;
    const mTy = ty + 1.05;
    const zM = getElevationAt ? getElevationAt(mTx, mTy) : 0;
    const pM = tileToScreen(mTx, mTy, zM);
    const anim = this.villagerAnims.adult[def.merchantGender];
    const frames = anim.idle.SE;
    this.merchantSpr.texture = frames[Math.floor(timeSec * 2.2) % frames.length];
    this.merchantSpr.anchor.set(0.5, anim.anchorY);
    this.merchantSpr.x = Math.round(pM.x);
    this.merchantSpr.y = Math.round(pM.y);
    this.merchantSpr.zIndex = isoDepth(mTx, mTy, zM, 20);
    this.merchantSpr.tint = def.bannerTintHex === 0xeab444 ? 0xfff3d4 : 0xffffff;

    // Gentle festival lantern bloom accent (main light carving happens in deferred lightmap!)
    const gAlpha = (0.1 + emissiveStrength * 0.28) * (0.9 + Math.sin(timeSec * 3.1) * 0.1);
    this.glowLeft.x = this.bannerLeftSpr.x + 8;
    this.glowLeft.y = this.bannerLeftSpr.y - 36;
    this.glowLeft.alpha = gAlpha;
    this.glowRight.x = this.bannerRightSpr.x - 8;
    this.glowRight.y = this.bannerRightSpr.y - 36;
    this.glowRight.alpha = gAlpha;
    this.glowStall.x = this.stallSpr.x;
    this.glowStall.y = this.stallSpr.y - 32;
    this.glowStall.alpha = gAlpha * 1.15;

    if (showDebugHitboxes) {
      this.debugGfx.ellipse(Math.round(pStall.x), Math.round(pStall.y - 4), 28, 14).stroke({ color: 0xeab444, width: 1 });
      this.debugGfx.ellipse(Math.round(pM.x), Math.round(pM.y), 9, 4.5).stroke({ color: 0x92c8c8, width: 1 });
    }
  }

  collectPointLights(
    out: PointLightDesc[],
    festivals: FestivalManager,
    emissiveStrength: number,
    timeSec: number,
  ): void {
    if (!festivals.isActive || !this.stallSpr.visible) return;
    const flick = 0.92 + Math.sin(timeSec * 4.4) * 0.08;
    const intensity = (0.18 + emissiveStrength * 0.72) * flick;
    out.push(
      { x: this.stallSpr.x, y: this.stallSpr.y - 28, radius: 108, color: 0xffc06a, intensity: intensity * 1.1 },
      { x: this.bannerLeftSpr.x + 8, y: this.bannerLeftSpr.y - 30, radius: 74, color: 0xffb85e, intensity: intensity * 0.85 },
      { x: this.bannerRightSpr.x - 8, y: this.bannerRightSpr.y - 30, radius: 74, color: 0xffb85e, intensity: intensity * 0.85 },
    );
  }
}
