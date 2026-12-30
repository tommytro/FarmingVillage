import { Container, Graphics, Sprite } from 'pixi.js';
import {
  buildAllLivestockAnimSets,
  buildJuvenileLivestockAnimSets,
  type LivestockAnimSet,
} from '../art/entityAnimations';
import type { RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { LIVESTOCK_DEFS, type LivestockRecord, type LivestockSpecies } from '../sim/livestock';
import { setSpriteShadowProfile } from './lightingSystem';

/**
 * Renders palette-locked Clear-Sky Highland 40 farm animals, pack donkeys, and riding horses
 * on `world.objectLayer` with continuous idle/graze/walk sprite animations, unclipped shadows,
 * strict 1× integer unit scale (zero-mixel rule), and crisp saddle/produce/hunger/heart markers.
 */
export class LivestockRenderer {
  private readonly textures: Record<LivestockSpecies, LivestockAnimSet>;
  private readonly juvenileTextures: Record<LivestockSpecies, LivestockAnimSet>;
  private readonly sprites = new Map<string, Sprite>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.textures = buildAllLivestockAnimSets(atlas);
    this.juvenileTextures = buildJuvenileLivestockAnimSets(atlas);
    this.overlayGfx.zIndex = 999995;
    this.hostLayer.addChild(this.overlayGfx);
  }

  reattachToLayer(layer: Container): void {
    this.hostLayer = layer;
    if (!layer.children.includes(this.overlayGfx)) {
      layer.addChild(this.overlayGfx);
    }
    for (const s of this.sprites.values()) {
      if (!layer.children.includes(s)) layer.addChild(s);
    }
  }

  sync(
    animals: readonly LivestockRecord[],
    mountedAnimalId: string | null,
    timeSec: number,
    showDebugHitboxes: boolean,
  ): void {
    this.overlayGfx.clear();

    const visible = animals.filter((a) => !a.inTransitCaravanId);
    const activeIds = new Set(visible.map((a) => a.id));
    for (const [id, spr] of this.sprites) {
      if (!activeIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.sprites.delete(id);
      }
    }

    for (const a of visible) {
      const animSet = a.lifeStage === 'juvenile' ? this.juvenileTextures[a.species] : this.textures[a.species];
      let spr = this.sprites.get(a.id);
      if (!spr) {
        spr = new Sprite(animSet.idle.SE[0]);
        spr.anchor.set(0.5, animSet.anchorY);
        this.hostLayer.addChild(spr);
        this.sprites.set(a.id, spr);
      }
      const rxBase = a.species === 'cow' || a.species === 'horse' ? 13 : a.species === 'chicken' ? 6.5 : 10;
      const rx = a.lifeStage === 'juvenile' ? rxBase * 0.72 : rxBase;
      setSpriteShadowProfile(spr, { kind: 'standard', contactRx: rx, contactRy: rx * 0.46 });
      spr.anchor.set(0.5, animSet.anchorY);

      const pos = tileToScreen(a.tx, a.ty, 0);
      const isMounted = mountedAnimalId === a.id;
      const isMoving =
        isMounted || Math.hypot(a.targetTx - a.tx, a.targetTy - a.ty) > 0.25 || a.assignment === 'follow_player';

      const idSeed = a.id.charCodeAt(a.id.length - 1) * 1.9 + a.id.charCodeAt(0) * 0.4;
      if (isMoving) {
        const frames = animSet.walk[a.facing];
        spr.texture = frames[Math.abs(Math.floor(a.walkPhase * 1.4)) % frames.length];
      } else if (((timeSec + idSeed) % 7.5) > 5.2) {
        const frames = animSet.graze[a.facing];
        spr.texture = frames[Math.floor(timeSec * 3.2 + idSeed) % frames.length];
      } else {
        const frames = animSet.idle[a.facing];
        spr.texture = frames[Math.floor(timeSec * 2.2 + idSeed) % frames.length];
      }

      // Pre-mirrored directional textures -> keep scale strictly (1, 1)!
      spr.scale.set(1, 1);
      spr.tint = 0xffffff;
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(a.tx, a.ty, 0, isMounted ? 19 : 17);

      const cx = Math.round(pos.x);
      const topH =
        a.lifeStage === 'juvenile'
          ? a.species === 'horse'
            ? 34
            : a.species === 'chicken'
              ? 17
              : 26
          : a.species === 'horse'
            ? 46
            : a.species === 'chicken'
              ? 24
              : 36;
      const topY = Math.round(pos.y - topH);

      // Saddlebag / Saddle 1x pixel indicators so Donkeys & Horses read clearly at a glance
      if (a.species === 'donkey' && a.owned) {
        const bagCol = a.assignment === 'town_haul' ? 0x9a7554 : 0xbd7e26;
        this.overlayGfx.rect(cx - 8, Math.round(pos.y - 20), 5, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 7, Math.round(pos.y - 19), 3, 3).fill({ color: bagCol });
        this.overlayGfx.rect(cx + 3, Math.round(pos.y - 20), 5, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx + 4, Math.round(pos.y - 19), 3, 3).fill({ color: bagCol });
      } else if (a.species === 'horse' && a.owned) {
        this.overlayGfx.rect(cx - 5, Math.round(pos.y - 26), 10, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 4, Math.round(pos.y - 25), 8, 3).fill({ color: 0x4678a8 });
      }

      if (isMounted) continue;

      // Overhead crisp 1x status beacons
      if (a.heartFlashTimer > 0) {
        const hy = topY - Math.round((1.4 - a.heartFlashTimer) * 6);
        this.overlayGfx.rect(cx - 3, hy - 2, 6, 4).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 2, hy - 1, 4, 2).fill({ color: 0xc24a44 });
      } else if (a.isWild) {
        const wy = topY + Math.round(Math.sin(timeSec * 3.5 + a.tx) * 1.4);
        this.overlayGfx.poly([cx, wy - 4, cx + 4, wy, cx, wy + 4, cx - 4, wy]).fill({ color: PALETTE.ink });
        this.overlayGfx.poly([cx, wy - 2, cx + 2, wy, cx, wy + 2, cx - 2, wy]).fill({ color: 0x98c462 });
      } else if (a.produceReady) {
        const py = topY + Math.round(Math.sin(timeSec * 4.5 + a.tx) * 1.6);
        this.overlayGfx.rect(cx - 3, py - 8, 6, 8).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 2, py - 7, 4, 6).fill({ color: PALETTE.amberBase });
        this.overlayGfx.rect(cx - 1, py - 6, 2, 3).fill({ color: PALETTE.ink });
      } else if (a.hunger < 40) {
        this.overlayGfx.rect(cx - 3, topY - 4, 6, 6).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 2, topY - 3, 4, 4).fill({ color: 0xc24a44 });
      } else if (a.assignment === 'follow_player') {
        this.overlayGfx.rect(cx - 2, topY - 2, 4, 4).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 1, topY - 1, 2, 2).fill({ color: 0x92c8c8 });
      } else if (a.assignment === 'trade_route') {
        this.overlayGfx.rect(cx - 2, topY - 2, 4, 4).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 1, topY - 1, 2, 2).fill({ color: PALETTE.amberBase });
      } else if (a.lifeStage === 'juvenile') {
        this.overlayGfx.rect(cx - 2, topY + 2, 4, 4).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 1, topY + 3, 2, 2).fill({ color: PALETTE.ivory });
      }

      if (showDebugHitboxes) {
        const rx = a.species === 'cow' || a.species === 'horse' ? 13 : a.species === 'chicken' ? 8 : 11;
        const col = a.isWild ? 0x98c462 : LIVESTOCK_DEFS[a.species].canRide ? 0x4678a8 : 0xeab444;
        this.overlayGfx.ellipse(Math.round(pos.x), Math.round(pos.y), rx, rx * 0.45).stroke({ color: col, width: 1.5, alpha: 0.9 });
      }
    }
  }
}
