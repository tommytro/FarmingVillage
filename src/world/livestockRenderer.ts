import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { LIVESTOCK_DEFS, type LivestockRecord, type LivestockSpecies } from '../sim/livestock';

const SPECIES_TINTS: Record<LivestockSpecies, number> = {
  chicken: 0xfff0c4,
  sheep: 0xf5f2e0,
  cow: 0xe8c4a8,
  donkey: 0xc8d0d8,
  horse: 0xd8a882,
};

/**
 * Renders palette-locked Clear-Sky Highland 40 farm animals, pack donkeys, and riding horses
 * on `world.objectLayer` (TEMP Guardrail-#5 placeholders pending 429 quota reset; strictly
 * `scale.x = ±1, scale.y = 1` with crisp 1× saddle/saddlebag/produce/hunger/heart markers!).
 */
export class LivestockRenderer {
  private readonly textures: Record<LivestockSpecies, { se: Texture; ne: Texture }>;
  private readonly sprites = new Map<string, Sprite>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    const makePair = (seImg: HTMLImageElement, neImg: HTMLImageElement, rx: number, ry: number) => ({
      se: buildSpriteTextureFromImage(seImg, {
        shadow: { rx, ry, offsetX: 0, offsetY: -1, alpha: 0.32 },
      }),
      ne: buildSpriteTextureFromImage(neImg, {
        shadow: { rx, ry, offsetX: 0, offsetY: -1, alpha: 0.32 },
      }),
    });
    this.textures = {
      chicken: makePair(atlas.animalChickenSE, atlas.animalChickenNE, 10, 4.5),
      sheep: makePair(atlas.animalSheepSE, atlas.animalSheepNE, 12, 5.2),
      cow: makePair(atlas.animalCowSE, atlas.animalCowNE, 14, 6.0),
      donkey: makePair(atlas.animalDonkeySE, atlas.animalDonkeyNE, 13, 5.6),
      horse: makePair(atlas.animalHorseSE, atlas.animalHorseNE, 14, 6.2),
    };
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
      let spr = this.sprites.get(a.id);
      if (!spr) {
        spr = new Sprite(this.textures[a.species].se);
        spr.anchor.set(0.5, 0.78);
        this.hostLayer.addChild(spr);
        this.sprites.set(a.id, spr);
      }

      const pair = this.textures[a.species];
      const useNE = a.facing === 'NE' || a.facing === 'NW';
      const flipX = a.facing === 'SW' || a.facing === 'NW';
      spr.texture = useNE ? pair.ne : pair.se;
      // Strict integer unit scale (zero-mixel rule)
      spr.scale.set(flipX ? -1 : 1, 1);
      spr.tint = a.isWild ? SPECIES_TINTS[a.species] : SPECIES_TINTS[a.species];

      const pos = tileToScreen(a.tx, a.ty, 0);
      const isMounted = mountedAnimalId === a.id;
      const isMoving =
        isMounted || Math.hypot(a.targetTx - a.tx, a.targetTy - a.ty) > 0.25 || a.assignment === 'follow_player';
      const bob = isMoving ? Math.abs(Math.sin(a.walkPhase)) * 1.4 : 0;
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y - bob);
      spr.zIndex = isoDepth(a.tx, a.ty, 0, isMounted ? 19 : 17);

      const cx = Math.round(pos.x);
      const topY = Math.round(pos.y - 34 - bob);

      // Saddlebag / Saddle 1x pixel indicators so Donkeys & Horses read clearly at a glance
      if (a.species === 'donkey' && a.owned) {
        const bagCol = a.assignment === 'town_haul' ? 0x9a7554 : 0xbd7e26;
        this.overlayGfx.rect(cx - 8, Math.round(pos.y - 19 - bob), 5, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 7, Math.round(pos.y - 18 - bob), 3, 3).fill({ color: bagCol });
        this.overlayGfx.rect(cx + 3, Math.round(pos.y - 19 - bob), 5, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx + 4, Math.round(pos.y - 18 - bob), 3, 3).fill({ color: bagCol });
      } else if (a.species === 'horse' && a.owned) {
        this.overlayGfx.rect(cx - 5, Math.round(pos.y - 21 - bob), 10, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 4, Math.round(pos.y - 20 - bob), 8, 3).fill({ color: 0x4678a8 });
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
