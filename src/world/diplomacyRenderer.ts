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
 * (incoming orders/surplus, inter-city trade routes, and player NPC-led carts — either
 * hitched to exact Horses/Donkeys or hand-pushed right in front of the NPC!).
 */
export class DiplomacyRenderer {
  private readonly textures: Record<'male' | 'female', { se: Texture; ne: Texture }>;
  private readonly donkeyTex: { se: Texture; ne: Texture };
  private readonly horseTex: { se: Texture; ne: Texture };
  private readonly cartTex: Texture;
  private readonly envoySprites = new Map<string, Sprite>();
  private readonly caravanSprites = new Map<string, Sprite>();
  private readonly caravanPackSprites = new Map<string, Sprite[]>();
  private readonly caravanCartSprites = new Map<string, Sprite[]>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.cartTex = buildSpriteTextureFromImage(atlas.tradeCart, {
      shadow: { rx: 14, ry: 6, offsetX: 0, offsetY: -1, alpha: 0.3 },
    });
    this.donkeyTex = {
      se: buildSpriteTextureFromImage(atlas.animalDonkeySE, {
        shadow: { rx: 12, ry: 5, offsetX: 0, offsetY: -1, alpha: 0.34 },
      }),
      ne: buildSpriteTextureFromImage(atlas.animalDonkeyNE, {
        shadow: { rx: 12, ry: 5, offsetX: 0, offsetY: -1, alpha: 0.34 },
      }),
    };
    this.horseTex = {
      se: buildSpriteTextureFromImage(atlas.animalHorseSE, {
        shadow: { rx: 13, ry: 5.5, offsetX: 0, offsetY: -1, alpha: 0.34 },
      }),
      ne: buildSpriteTextureFromImage(atlas.animalHorseNE, {
        shadow: { rx: 13, ry: 5.5, offsetX: 0, offsetY: -1, alpha: 0.34 },
      }),
    };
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
    for (const list of this.caravanPackSprites.values()) {
      for (const ps of list) {
        if (!layer.children.includes(ps)) layer.addChild(ps);
      }
    }
    for (const list of this.caravanCartSprites.values()) {
      for (const cs of list) {
        if (!layer.children.includes(cs)) layer.addChild(cs);
      }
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

    // 2. Clean up despawned caravan sprites (driver, animals, carts)
    const activeCaravanIds = new Set(diplomacy.caravans.map((c) => c.id));
    for (const [id, spr] of this.caravanSprites) {
      if (!activeCaravanIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.caravanSprites.delete(id);
        const packList = this.caravanPackSprites.get(id);
        if (packList) {
          for (const ps of packList) {
            ps.removeFromParent();
            ps.destroy();
          }
          this.caravanPackSprites.delete(id);
        }
        const cartList = this.caravanCartSprites.get(id);
        if (cartList) {
          for (const cs of cartList) {
            cs.removeFromParent();
            cs.destroy();
          }
          this.caravanCartSprites.delete(id);
        }
      }
    }

    for (const c of diplomacy.caravans) {
      const gender = c.direction === 'outgoing' && c.driverGender ? c.driverGender : 'male';
      let spr = this.caravanSprites.get(c.id);
      if (!spr) {
        spr = new Sprite(this.textures[gender].se);
        spr.anchor.set(0.5, 0.84);
        this.hostLayer.addChild(spr);
        this.caravanSprites.set(c.id, spr);
      }
      const useNE = c.facing === 'NE' || c.facing === 'NW';
      const flipX = c.facing === 'SW' || c.facing === 'NW';
      spr.texture = useNE ? this.textures[gender].ne : this.textures[gender].se;
      spr.scale.x = flipX ? -1 : 1;
      spr.tint = c.direction === 'outgoing' && c.driverTintHex ? c.driverTintHex : c.bannerTintHex;

      const pos = tileToScreen(c.tx, c.ty, 0);
      const bob = c.state !== 'parked' ? Math.abs(Math.sin(c.walkPhase)) * 2.0 : 0;
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y - bob);
      spr.zIndex = isoDepth(c.tx, c.ty, 0, 19);

      const fwdDx = c.facing === 'SE' ? 0.85 : c.facing === 'NW' ? -0.85 : 0;
      const fwdDy = c.facing === 'SW' ? 0.85 : c.facing === 'NE' ? -0.85 : 0;
      const trailDx = -fwdDx;
      const trailDy = -fwdDy;

      // Exact draft animals hitched to this caravan
      const wantPack: Array<'donkey' | 'horse'> =
        c.direction === 'outgoing'
          ? [
              ...Array<'donkey'>(Math.min(4, c.packDonkeys ?? 0)).fill('donkey'),
              ...Array<'horse'>(Math.min(4, c.draftHorses ?? 0)).fill('horse'),
            ]
          : ['donkey'];
      let packList = this.caravanPackSprites.get(c.id);
      if (!packList) {
        packList = [];
        this.caravanPackSprites.set(c.id, packList);
      }
      while (packList.length > wantPack.length) {
        const rem = packList.pop()!;
        rem.removeFromParent();
        rem.destroy();
      }
      while (packList.length < wantPack.length) {
        const ps = new Sprite(this.donkeyTex.se);
        ps.anchor.set(0.5, 0.78);
        this.hostLayer.addChild(ps);
        packList.push(ps);
      }
      for (let pi = 0; pi < wantPack.length; pi++) {
        const pKind = wantPack[pi];
        const ps = packList[pi];
        const pPair = pKind === 'horse' ? this.horseTex : this.donkeyTex;
        ps.texture = useNE ? pPair.ne : pPair.se;
        ps.scale.set(flipX ? -1 : 1, 1);
        ps.tint = pKind === 'horse' ? 0xd8a882 : 0xc8d0d8;
        const ptx = c.tx + trailDx * (pi + 1);
        const pty = c.ty + trailDy * (pi + 1);
        const pPos = tileToScreen(ptx, pty, 0);
        const pBob = c.state !== 'parked' ? Math.abs(Math.sin(c.walkPhase - pi * 0.9)) * 1.6 : 0;
        ps.x = Math.round(pPos.x);
        ps.y = Math.round(pPos.y - pBob);
        ps.zIndex = isoDepth(ptx, pty, 0, 18);
      }

      // Render real Trade Cart(s): in FRONT of NPC if hand-pushed, trailing behind animals otherwise!
      const cartCount =
        c.direction === 'outgoing'
          ? Math.max(c.handPushed ? 1 : 0, Math.min(4, c.cartBuildingIds?.length ?? 0))
          : 1;
      let cartList = this.caravanCartSprites.get(c.id);
      if (!cartList) {
        cartList = [];
        this.caravanCartSprites.set(c.id, cartList);
      }
      while (cartList.length > cartCount) {
        const rem = cartList.pop()!;
        rem.removeFromParent();
        rem.destroy();
      }
      while (cartList.length < cartCount) {
        const cs = new Sprite(this.cartTex);
        cs.anchor.set(0.5, 0.8);
        cs.tint = 0xf0dec4;
        this.hostLayer.addChild(cs);
        cartList.push(cs);
      }
      for (let ci = 0; ci < cartCount; ci++) {
        const cs = cartList[ci];
        let ctx: number;
        let cty: number;
        if (c.handPushed && ci === 0) {
          // NPC pushes the cart directly in front of them!
          ctx = c.tx + fwdDx * 0.92;
          cty = c.ty + fwdDy * 0.92;
        } else {
          const offsetIdx = wantPack.length + 1 + ci;
          ctx = c.tx + trailDx * offsetIdx;
          cty = c.ty + trailDy * offsetIdx;
        }
        const cPos = tileToScreen(ctx, cty, 0);
        const cBob = c.state !== 'parked' ? Math.abs(Math.sin(c.walkPhase + 0.5)) * (c.handPushed ? 1.5 : 1.1) : 0;
        cs.scale.set(flipX ? -0.68 : 0.68, 0.68);
        cs.x = Math.round(cPos.x);
        cs.y = Math.round(cPos.y - cBob);
        cs.zIndex = isoDepth(ctx, cty, 0, 17);
      }

      // Visible overhead cargo bundle(s) — shows stacked crate pips for mixed-cargo caravans!
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y - 51 - bob);
      const bundleCol =
        c.direction === 'inter_city' ? 0x62d4ff : c.handPushed ? 0xc09266 : PALETTE.amberBase;
      const boxCount = Math.min(3, Math.max(1, c.cargo.length));
      for (let bi = 0; bi < boxCount; bi++) {
        const oy = by - bi * 4;
        this.overlayGfx.rect(bx - 5, oy - 4, 10, 6).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx - 4, oy - 3, 8, 4).fill({ color: bi === 1 ? 0x72a44c : bi === 2 ? 0x4678a8 : bundleCol });
        this.overlayGfx.rect(bx - 3, oy - 2, 6, 1).fill({ color: PALETTE.ivory });
      }

      const stanceCol = STANCE_COLORS[diplomacy.getStance(c.cityId)];
      this.overlayGfx.rect(bx - 1, by - 7, 3, 3).fill({ color: PALETTE.ink });
      this.overlayGfx.rect(bx, by - 6, 1, 1).fill({ color: stanceCol });

      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 12, 6)
          .stroke({ color: bundleCol, width: 1.5, alpha: 0.92 });
      }
    }
  }
}
