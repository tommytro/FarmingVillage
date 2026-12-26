import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import type { DiplomacyManager, DiplomaticStance } from '../sim/diplomacy';
import type { NeighborCitySpec } from '../sim/worldGen';

const STANCE_COLORS: Record<DiplomaticStance, number> = {
  allied: 0x62f28a,
  friendly: 0x72a44c,
  neutral: 0x4678a8,
  hostile: 0xc24a44,
};

/**
 * Renders palette-locked Clear-Sky Highland 40 City Envoys & live Physical Trade Caravans
 * on `world.objectLayer` (reusing adult villager PNG turnarounds — zero code-drawn world art!).
 */
export class DiplomacyRenderer {
  private readonly textures: Record<'male' | 'female', { se: Texture; ne: Texture }>;
  private readonly envoySprites = new Map<string, Sprite>();
  private readonly caravanSprites = new Map<string, Sprite>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.textures = {
      female: {
        se: buildSpriteTextureFromImage(atlas.villagerFemaleSE, {
          shadow: { rx: 9.5, ry: 4.2, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
        ne: buildSpriteTextureFromImage(atlas.villagerFemaleNE, {
          shadow: { rx: 9.5, ry: 4.2, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
      },
      male: {
        se: buildSpriteTextureFromImage(atlas.villagerMaleSE, {
          shadow: { rx: 10, ry: 4.5, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
        ne: buildSpriteTextureFromImage(atlas.villagerMaleNE, {
          shadow: { rx: 10, ry: 4.5, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
      },
    };
    this.overlayGfx.zIndex = 999996;
    this.hostLayer.addChild(this.overlayGfx);
  }

  reattachToLayer(layer: Container): void {
    this.hostLayer = layer;
    if (!layer.children.includes(this.overlayGfx)) {
      layer.addChild(this.overlayGfx);
    }
    for (const s of this.envoySprites.values()) {
      if (!layer.children.includes(s)) layer.addChild(s);
    }
    for (const s of this.caravanSprites.values()) {
      if (!layer.children.includes(s)) layer.addChild(s);
    }
  }

  sync(
    cities: readonly NeighborCitySpec[],
    diplomacy: DiplomacyManager,
    timeSec: number,
    showDebugHitboxes: boolean,
  ): void {
    this.overlayGfx.clear();

    // 1. Render City Envoys in each Neighboring City plaza
    const activeCityIds = new Set(cities.map((c) => c.id));
    for (const [id, spr] of this.envoySprites) {
      if (!activeCityIds.has(id as NeighborCitySpec['id'])) {
        spr.removeFromParent();
        spr.destroy();
        this.envoySprites.delete(id);
      }
    }

    for (const city of cities) {
      let spr = this.envoySprites.get(city.id);
      if (!spr) {
        spr = new Sprite(this.textures[city.envoyGender].se);
        spr.anchor.set(0.5, 0.84);
        this.hostLayer.addChild(spr);
        this.envoySprites.set(city.id, spr);
      }
      spr.texture = this.textures[city.envoyGender].se;
      spr.tint = city.bannerTintHex;
      const pos = tileToScreen(city.envoyTx, city.envoyTy, 0);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(city.envoyTx, city.envoyTy, 0, 18);

      const stance = diplomacy.getStance(city.id);
      const crestCol = STANCE_COLORS[stance];
      const bob = Math.round(Math.sin(timeSec * 2.8 + city.centerTx) * 1.4);
      const cx = Math.round(pos.x);
      const cy = Math.round(pos.y - 54 + bob);

      // Crisp 1x pixel overhead diplomatic stance crest
      this.overlayGfx
        .poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy])
        .fill({ color: PALETTE.ink });
      this.overlayGfx
        .poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy])
        .fill({ color: crestCol });

      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 11, 5.5)
          .stroke({ color: crestCol, width: 1.5, alpha: 0.92 });
      }
    }

    // 2. Render Physical Trade Caravans traveling curved dirt highways
    const activeCaravanIds = new Set(diplomacy.caravans.map((c) => c.id));
    for (const [id, spr] of this.caravanSprites) {
      if (!activeCaravanIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.caravanSprites.delete(id);
      }
    }

    for (const c of diplomacy.caravans) {
      let spr = this.caravanSprites.get(c.id);
      if (!spr) {
        spr = new Sprite(this.textures.male.se);
        spr.anchor.set(0.5, 0.84);
        this.hostLayer.addChild(spr);
        this.caravanSprites.set(c.id, spr);
      }
      const useNE = c.facing === 'NE' || c.facing === 'NW';
      const flipX = c.facing === 'SW' || c.facing === 'NW';
      spr.texture = useNE ? this.textures.male.ne : this.textures.male.se;
      spr.scale.x = flipX ? -1 : 1;
      spr.tint = c.bannerTintHex;

      const pos = tileToScreen(c.tx, c.ty, 0);
      const bob = c.state !== 'parked' ? Math.abs(Math.sin(c.walkPhase)) * 2.0 : 0;
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y - bob);
      spr.zIndex = isoDepth(c.tx, c.ty, 0, 19);

      // Visible golden cargo bundle overhead + stance dot
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y - 51 - bob);
      this.overlayGfx.rect(bx - 5, by - 4, 10, 7).fill({ color: PALETTE.ink });
      this.overlayGfx.rect(bx - 4, by - 3, 8, 5).fill({ color: PALETTE.amberBase });
      this.overlayGfx.rect(bx - 3, by - 2, 6, 1).fill({ color: PALETTE.ivory });

      const stanceCol = STANCE_COLORS[diplomacy.getStance(c.cityId)];
      this.overlayGfx.rect(bx - 1, by - 7, 3, 3).fill({ color: PALETTE.ink });
      this.overlayGfx.rect(bx, by - 6, 1, 1).fill({ color: stanceCol });

      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 12, 6)
          .stroke({ color: PALETTE.amberBase, width: 1.5, alpha: 0.92 });
      }
    }
  }
}
