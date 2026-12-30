import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  buildAllLivestockAnimSets,
  buildRollingCartFrames,
  buildShipSailFrames,
  buildVillagerAnimSet,
  type LivestockAnimSet,
  type VillagerAnimSet,
} from '../art/entityAnimations';
import type { RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import type { DiplomacyManager, DiplomaticStance } from '../sim/diplomacy';
import type { NeighborCitySpec } from '../sim/worldGen';
import { setSpriteShadowProfile } from './lightingSystem';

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
  private readonly textures: Record<'male' | 'female', VillagerAnimSet>;
  private readonly livestockAnims: Record<'donkey' | 'horse', LivestockAnimSet>;
  private readonly shipFrames: { se: Texture[]; ne: Texture[] };
  private readonly cartFrames: Texture[];
  private readonly envoySprites = new Map<string, Sprite>();
  private readonly caravanSprites = new Map<string, Sprite>();
  private readonly caravanPackSprites = new Map<string, Sprite[]>();
  private readonly caravanCartSprites = new Map<string, Sprite[]>();
  private readonly caravanEscortSprites = new Map<string, Sprite[]>();
  private readonly cityScoutSprites = new Map<string, Sprite>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.cartFrames = buildRollingCartFrames(atlas.tradeCart, {
      rx: 16,
      ry: 6.5,
      offsetX: 0,
      offsetY: -1,
      alpha: 0.3,
    });
    this.shipFrames = {
      se: buildShipSailFrames(atlas.tradeShipSE),
      ne: buildShipSailFrames(atlas.tradeShipNE),
    };
    const allLivestock = buildAllLivestockAnimSets(atlas);
    this.livestockAnims = {
      donkey: allLivestock.donkey,
      horse: allLivestock.horse,
    };
    this.textures = {
      female: buildVillagerAnimSet(atlas.villagerFemaleSE, atlas.villagerFemaleNE, 9.5),
      male: buildVillagerAnimSet(atlas.villagerMaleSE, atlas.villagerMaleNE, 10),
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
    for (const list of this.caravanEscortSprites.values()) {
      for (const es of list) {
        if (!layer.children.includes(es)) layer.addChild(es);
      }
    }
    for (const s of this.cityScoutSprites.values()) {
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
      const eSet = this.textures[city.envoyGender];
      let spr = this.envoySprites.get(city.id);
      if (!spr) {
        spr = new Sprite(eSet.idle.SE[0]);
        spr.anchor.set(0.5, eSet.anchorY);
        setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 9.5, contactRy: 4.5 });
        this.hostLayer.addChild(spr);
        this.envoySprites.set(city.id, spr);
      }
      spr.texture = eSet.idle.SE[Math.floor(timeSec * 2.4 + city.centerTx) % eSet.idle.SE.length];
      spr.scale.set(1, 1);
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
        const escList = this.caravanEscortSprites.get(id);
        if (escList) {
          for (const es of escList) {
            es.removeFromParent();
            es.destroy();
          }
          this.caravanEscortSprites.delete(id);
        }
      }
    }

    for (const c of diplomacy.caravans) {
      if (c.transportMode === 'sea') {
        let spr = this.caravanSprites.get(c.id);
        if (!spr) {
          spr = new Sprite(this.shipFrames.se[0]);
          spr.anchor.set(0.5, 0.72);
          setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 24, contactRy: 10 });
          this.hostLayer.addChild(spr);
          this.caravanSprites.set(c.id, spr);
        }
        const useNE = c.facing === 'NE' || c.facing === 'NW';
        const flipX = c.facing === 'SW' || c.facing === 'NW';
        const sFrames = useNE ? this.shipFrames.ne : this.shipFrames.se;
        spr.texture = sFrames[Math.floor(timeSec * 3.2 + c.tx * 0.4) % sFrames.length];
        spr.scale.set(flipX ? -1 : 1, 1);
        spr.tint = c.underAmbush ? 0xff9a8a : 0xffffff;
        const pos = tileToScreen(c.tx, c.ty, 0);
        const swell = Math.sin(timeSec * 2.5 + c.tx * 0.4) * 1.4;
        const sx = Math.round(pos.x);
        const sy = Math.round(pos.y + swell);
        spr.x = sx;
        spr.y = sy;
        spr.zIndex = isoDepth(c.tx, c.ty, 0, 19);

        // Trailing whitecap ocean wake pixels when sailing
        if (c.state !== 'parked') {
          const dirX = c.facing === 'SE' || c.facing === 'NE' ? -26 : 26;
          this.overlayGfx
            .rect(sx + dirX - 6, sy + 7, 12, 1)
            .fill({ color: PALETTE.ivory, alpha: 0.72 });
          this.overlayGfx
            .rect(sx + Math.round(dirX * 1.45) - 8, sy + 10, 16, 1)
            .fill({ color: PALETTE.waterLight, alpha: 0.56 });
        }

        // Small stance pennant pip at the top of the real pixel-art mast
        const stance = diplomacy.getStance(c.cityId);
        const flagCol = c.underAmbush ? 0xc24a44 : c.direction === 'outgoing' ? 0x62f28a : STANCE_COLORS[stance];
        this.overlayGfx.rect(sx - 4, sy - 86, 8, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(sx - 3, sy - 85, 6, 3).fill({ color: flagCol });

        // Onboard Marine escort pips
        const escCount = c.escorts?.length ?? 0;
        for (let ei = 0; ei < escCount; ei++) {
          const ex = sx - 12 + ei * 8;
          this.overlayGfx.rect(ex - 2, sy - 14, 5, 5).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(ex - 1, sy - 13, 3, 3).fill({ color: c.escorts![ei].duty === 'soldier' ? 0xc24a44 : 0x4678a8 });
        }

        if (c.underAmbush) {
          const pulse = Math.round(Math.sin(timeSec * 10) * 2);
          this.overlayGfx.rect(sx - 5, sy - 102 + pulse, 10, 12).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(sx - 4, sy - 101 + pulse, 8, 10).fill({ color: 0xc24a44 });
          this.overlayGfx.rect(sx - 1, sy - 99 + pulse, 2, 5).fill({ color: PALETTE.ivory });
          this.overlayGfx.rect(sx - 1, sy - 93 + pulse, 2, 2).fill({ color: PALETTE.ivory });
        }
        if (showDebugHitboxes) {
          this.overlayGfx.ellipse(sx, sy, 32, 14).stroke({ color: 0x62d4ff, width: 1.5, alpha: 0.95 });
        }
        continue;
      }

      const gender = c.direction === 'outgoing' && c.driverGender ? c.driverGender : 'male';
      const dSet = this.textures[gender];
      let spr = this.caravanSprites.get(c.id);
      if (!spr) {
        spr = new Sprite(dSet.idle.SE[0]);
        spr.anchor.set(0.5, dSet.anchorY);
        setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 9.5, contactRy: 4.5 });
        this.hostLayer.addChild(spr);
        this.caravanSprites.set(c.id, spr);
      }
      const flipX = c.facing === 'SW' || c.facing === 'NW';
      const dFrames = c.state !== 'parked' ? dSet.walk[c.facing] : dSet.idle[c.facing];
      spr.texture = dFrames[Math.abs(Math.floor(c.state !== 'parked' ? c.walkPhase * 1.6 : timeSec * 2.5)) % dFrames.length];
      spr.scale.set(1, 1);
      spr.tint = c.direction === 'outgoing' && c.driverTintHex ? c.driverTintHex : c.bannerTintHex;

      const pos = tileToScreen(c.tx, c.ty, 0);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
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
        const ps = new Sprite(this.livestockAnims.donkey.idle.SE[0]);
        ps.anchor.set(0.5, this.livestockAnims.donkey.anchorY);
        setSpriteShadowProfile(ps, { kind: 'standard', contactRx: 11, contactRy: 5 });
        this.hostLayer.addChild(ps);
        packList.push(ps);
      }
      for (let pi = 0; pi < wantPack.length; pi++) {
        const pKind = wantPack[pi];
        const ps = packList[pi];
        const pSet = this.livestockAnims[pKind];
        const pFrames = c.state !== 'parked' ? pSet.walk[c.facing] : pSet.idle[c.facing];
        ps.texture = pFrames[Math.abs(Math.floor(c.state !== 'parked' ? c.walkPhase * 1.4 - pi : timeSec * 2.2)) % pFrames.length];
        ps.anchor.set(0.5, pSet.anchorY);
        ps.scale.set(1, 1);
        ps.tint = 0xffffff;
        const ptx = c.tx + trailDx * (pi + 1);
        const pty = c.ty + trailDy * (pi + 1);
        const pPos = tileToScreen(ptx, pty, 0);
        ps.x = Math.round(pPos.x);
        ps.y = Math.round(pPos.y);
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
        const cs = new Sprite(this.cartFrames[0]);
        cs.anchor.set(0.5, 0.8);
        setSpriteShadowProfile(cs, { kind: 'standard', contactRx: 16, contactRy: 7 });
        this.hostLayer.addChild(cs);
        cartList.push(cs);
      }
      for (let ci = 0; ci < cartCount; ci++) {
        const cs = cartList[ci];
        let ctx: number;
        let cty: number;
        if (c.handPushed && ci === 0) {
          ctx = c.tx + fwdDx * 0.98;
          cty = c.ty + fwdDy * 0.98;
        } else {
          const offsetIdx = wantPack.length + 1 + ci;
          ctx = c.tx + trailDx * offsetIdx;
          cty = c.ty + trailDy * offsetIdx;
        }
        const cPos = tileToScreen(ctx, cty, 0);
        const cBob = c.state !== 'parked' ? Math.abs(Math.sin(c.walkPhase + 0.5)) * (c.handPushed ? 1.4 : 1.0) : 0;
        cs.texture =
          c.state !== 'parked'
            ? this.cartFrames[Math.abs(Math.floor(c.walkPhase * 2 + ci)) % this.cartFrames.length]
            : this.cartFrames[0];
        // Strict 1x integer unit scale (zero-mixel rule)
        cs.scale.set(flipX ? -1 : 1, 1);
        cs.tint = 0xffffff;
        cs.x = Math.round(cPos.x);
        cs.y = Math.round(cPos.y - cBob);
        cs.zIndex = isoDepth(ctx, cty, 0, 17);
      }

      // Visible overhead cargo bundle(s) — shows stacked crate pips for mixed-cargo caravans!
      const bx = Math.round(pos.x);
      const by = Math.round(pos.y - 51);
      const bundleCol =
        c.direction === 'inter_city' ? 0x62d4ff : c.handPushed ? 0xc09266 : PALETTE.amberBase;
      const boxCount = Math.min(3, Math.max(1, c.cargo.length));
      for (let bi = 0; bi < boxCount; bi++) {
        const oy = by - bi * 4;
        this.overlayGfx.rect(bx - 5, oy - 4, 10, 6).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx - 4, oy - 3, 8, 4).fill({ color: bi === 1 ? 0x72a44c : bi === 2 ? 0x4678a8 : bundleCol });
        this.overlayGfx.rect(bx - 3, oy - 2, 6, 1).fill({ color: PALETTE.ivory });
      }

      // Guard / Soldier Escorts marching beside the caravan with real duty crests!
      const escorts = c.escorts ?? [];
      let escList = this.caravanEscortSprites.get(c.id);
      if (!escList) {
        escList = [];
        this.caravanEscortSprites.set(c.id, escList);
      }
      while (escList.length > escorts.length) {
        const rem = escList.pop()!;
        rem.removeFromParent();
        rem.destroy();
      }
      while (escList.length < escorts.length) {
        const es = new Sprite(this.textures.male.idle.SE[0]);
        es.anchor.set(0.5, this.textures.male.anchorY);
        setSpriteShadowProfile(es, { kind: 'standard', contactRx: 9.5, contactRy: 4.5 });
        this.hostLayer.addChild(es);
        escList.push(es);
      }
      for (let ei = 0; ei < escorts.length; ei++) {
        const esc = escorts[ei];
        const es = escList[ei];
        const escSet = this.textures[esc.gender];
        const side = ei === 0 ? -0.95 : 0.95;
        const etx = c.tx + (c.facing === 'SW' || c.facing === 'NE' ? side : 0);
        const ety = c.ty + (c.facing === 'SE' || c.facing === 'NW' ? side : 0);
        const ePos = tileToScreen(etx, ety, 0);
        const escMoving = !c.underAmbush && c.state !== 'parked';
        const escFrames = c.underAmbush ? escSet.attack[c.facing] : escMoving ? escSet.walk[c.facing] : escSet.idle[c.facing];
        es.texture = escFrames[Math.abs(Math.floor(escMoving ? c.walkPhase * 1.6 + ei : timeSec * 5 + ei)) % escFrames.length];
        es.anchor.set(0.5, escSet.anchorY);
        es.scale.set(1, 1);
        es.tint = esc.tintHex !== 0xffffff ? esc.tintHex : esc.duty === 'soldier' ? 0xf4e4dc : 0xe0ecf8;
        es.x = Math.round(ePos.x);
        es.y = Math.round(ePos.y);
        es.zIndex = isoDepth(etx, ety, 0, 18);
        const ecx = Math.round(ePos.x);
        const ecy = Math.round(ePos.y - 54);
        if (esc.duty === 'soldier') {
          this.overlayGfx.poly([ecx, ecy - 4, ecx + 4, ecy, ecx, ecy + 4, ecx - 4, ecy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([ecx, ecy - 2, ecx + 2, ecy, ecx, ecy + 2, ecx - 2, ecy]).fill({ color: 0xc24a44 });
        } else {
          this.overlayGfx.rect(ecx - 3, ecy - 3, 6, 6).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(ecx - 2, ecy - 2, 4, 4).fill({ color: 0x4678a8 });
        }
      }

      // Pulsing crimson `!` ambush beacon when highway bandits attack!
      if (c.underAmbush) {
        const pulse = Math.round(Math.sin(timeSec * 8) * 2);
        const ax = Math.round(pos.x);
        const ay = by - 16 + pulse;
        this.overlayGfx.rect(ax - 4, ay - 9, 8, 10).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(ax - 3, ay - 8, 6, 8).fill({ color: 0xff4e48 });
        this.overlayGfx.rect(ax - 1, ay - 7, 2, 4).fill({ color: PALETTE.ivory });
        this.overlayGfx.rect(ax - 1, ay - 2, 2, 1).fill({ color: PALETTE.ivory });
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

    // 3. Render City Military Scouts patrolling from undiscovered cities
    const activeScoutIds = new Set(diplomacy.cityScouts.map((s) => s.id));
    for (const [id, spr] of this.cityScoutSprites) {
      if (!activeScoutIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.cityScoutSprites.delete(id);
      }
    }
    for (const sc of diplomacy.cityScouts) {
      const sSet = this.textures.male;
      let spr = this.cityScoutSprites.get(sc.id);
      if (!spr) {
        spr = new Sprite(sSet.idle.SE[0]);
        spr.anchor.set(0.5, sSet.anchorY);
        setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 9.5, contactRy: 4.5 });
        this.hostLayer.addChild(spr);
        this.cityScoutSprites.set(sc.id, spr);
      }
      const sFrames = sc.lingerTimerSec <= 0 ? sSet.walk[sc.facing] : sSet.idle[sc.facing];
      spr.texture = sFrames[Math.abs(Math.floor(sc.lingerTimerSec <= 0 ? sc.walkPhase * 1.6 : timeSec * 2.4)) % sFrames.length];
      spr.scale.set(1, 1);
      spr.tint = sc.bannerTintHex;
      const pos = tileToScreen(sc.tx, sc.ty, 0);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(sc.tx, sc.ty, 0, 18);

      const cx = Math.round(pos.x);
      const cy = Math.round(pos.y - 54);
      const col = sc.state === 'returning' ? 0x62f28a : 0xeab444;
      this.overlayGfx
        .poly([cx, cy - 6, cx + 6, cy, cx, cy + 6, cx - 6, cy])
        .fill({ color: PALETTE.ink });
      this.overlayGfx
        .poly([cx, cy - 4, cx + 4, cy, cx, cy + 4, cx - 4, cy])
        .fill({ color: col });
      this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: PALETTE.ivory });

      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 10, 5)
          .stroke({ color: col, width: 1.5, alpha: 0.92 });
      }
    }
  }
}
