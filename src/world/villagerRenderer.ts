import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import {
  buildAllVillagerAnimSets,
  buildRollingCartFrames,
  type VillagerStageAnimAtlas,
} from '../art/entityAnimations';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { isPlayerSpouseId } from '../sim/family';
import type { RawImageAtlas } from '../art/spriteLoader';
import type { VillagerRecord } from '../sim/villagers';
import { setSpriteShadowProfile, type PointLightDesc } from './lightingSystem';

interface VillagerVisual {
  sprite: Sprite;
  cartSprite?: Sprite;
}

/**
 * Renders palette-locked Clear-Sky Highland 40 Male & Female Adult Villagers on `world.objectLayer`
 * with crisp 4-diagonal facing (SE/SW & NE/NW), grounded contact shadows, subtle walking bob,
 * rescue/visitor beacons, overhead carried-material bundles, and `F3` wireframe colliders.
 */
export class VillagerRenderer {
  private readonly textures: VillagerStageAnimAtlas;
  private readonly cartFrames: Texture[];
  private readonly visuals = new Map<string, VillagerVisual>();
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
    this.textures = buildAllVillagerAnimSets(atlas);
    this.overlayGfx.zIndex = 999997;
    this.hostLayer.addChild(this.overlayGfx);
  }

  reattachToLayer(layer: Container): void {
    this.hostLayer = layer;
    if (!layer.children.includes(this.overlayGfx)) {
      layer.addChild(this.overlayGfx);
    }
    for (const vis of this.visuals.values()) {
      if (!layer.children.includes(vis.sprite)) {
        layer.addChild(vis.sprite);
      }
      if (vis.cartSprite && !layer.children.includes(vis.cartSprite)) {
        layer.addChild(vis.cartSprite);
      }
    }
  }

  sync(
    villagers: readonly VillagerRecord[],
    timeSec: number,
    showDebugHitboxes: boolean,
    caveIdFilter: string | null = null,
  ): void {
    this.overlayGfx.clear();

    const filtered = villagers.filter((v) =>
      v.activity === 'trade_caravan' || v.activity === 'trade_escort'
        ? false
        : caveIdFilter === null
          ? !v.inCaveId
          : v.inCaveId === caveIdFilter,
    );
    const activeIds = new Set(filtered.map((v) => v.id));
    for (const [id, vis] of this.visuals) {
      if (!activeIds.has(id)) {
        vis.sprite.removeFromParent();
        vis.sprite.destroy();
        if (vis.cartSprite) {
          vis.cartSprite.removeFromParent();
          vis.cartSprite.destroy();
        }
        this.visuals.delete(id);
      }
    }

    for (const v of filtered) {
      let vis = this.visuals.get(v.id);
      const animSet = this.textures[v.lifeStage][v.gender];
      if (!vis) {
        const spr = new Sprite(animSet.idle.SE[0]);
        spr.anchor.set(0.5, animSet.anchorY);
        this.hostLayer.addChild(spr);
        vis = { sprite: spr };
        this.visuals.set(v.id, vis);
      }
      const rx = v.lifeStage === 'baby' ? 5 : v.lifeStage === 'child' ? 7 : v.lifeStage === 'teenager' ? 8.5 : 9.5;
      setSpriteShadowProfile(vis.sprite, {
        kind: 'standard',
        contactRx: rx,
        contactRy: rx * 0.45,
      });

      const flipX = v.facing === 'SW' || v.facing === 'NW';
      // Dedicated 1x life-stage sprites + pre-mirrored directions -> strictly (1, 1), ZERO mixels!
      vis.sprite.anchor.set(0.5, animSet.anchorY);
      vis.sprite.scale.set(1, 1);

      const drawTx = caveIdFilter !== null ? v.caveTx : v.tx;
      const drawTy = caveIdFilter !== null ? v.caveTy : v.ty;
      const pos = tileToScreen(drawTx, drawTy, 0);
      const isWorking =
        v.status !== 'captive' &&
        (v.activity === 'build_hammer' ||
          v.activity === 'farm_water' ||
          v.activity === 'farm_harvest' ||
          v.activity === 'livestock_collect' ||
          v.activity === 'livestock_feed' ||
          v.activity === 'livestock_tend' ||
          v.activity === 'gather_work' ||
          v.activity === 'cave_mine_inside' ||
          v.activity === 'fish_cast' ||
          v.activity === 'heal_treat_patient' ||
          v.activity === 'heal_brew_meds' ||
          v.activity === 'trade_hitch_animals' ||
          v.activity === 'trade_load_cart');
      const isMoving =
        v.status !== 'captive' &&
        !isWorking &&
        (v.activity === 'haul_pickup' ||
          v.activity === 'haul_deliver' ||
          v.activity === 'gather_return' ||
          v.activity === 'cave_travel_to' ||
          v.activity === 'cave_return' ||
          v.activity === 'market_stock_pickup' ||
          v.activity === 'market_stock_deliver' ||
          v.activity === 'fish_travel' ||
          v.activity === 'fish_return' ||
          v.activity === 'heal_fetch_meds' ||
          v.activity === 'seek_infirmary' ||
          v.activity === 'spouse_follow' ||
          v.activity === 'scout_explore' ||
          v.activity === 'scout_return' ||
          v.activity === 'trade_fetch_cart' ||
          (caveIdFilter === null && Math.hypot(v.targetTx - v.tx, v.targetTy - v.ty) > 0.35));

      const idSeed = v.id.charCodeAt(v.id.length - 1) * 1.7 + v.id.charCodeAt(0) * 0.3;
      if (v.activity === 'guard_fight') {
        const frames = animSet.attack[v.facing];
        vis.sprite.texture = frames[Math.floor(timeSec * 6 + idSeed) % frames.length];
      } else if (isWorking) {
        const frames = animSet.work[v.facing];
        vis.sprite.texture = frames[Math.floor(timeSec * 5 + idSeed) % frames.length];
      } else if (isMoving) {
        const frames = animSet.walk[v.facing];
        vis.sprite.texture = frames[Math.abs(Math.floor(v.walkPhase * 1.6)) % frames.length];
      } else {
        const blinkPhase = (timeSec + idSeed) % 4.3;
        if ((v.facing === 'SE' || v.facing === 'SW') && blinkPhase > 4.15) {
          vis.sprite.texture = animSet.idleBlink[v.facing];
        } else {
          const frames = animSet.idle[v.facing];
          vis.sprite.texture = frames[Math.floor(timeSec * 2.5 + idSeed) % frames.length];
        }
      }

      vis.sprite.x = Math.round(pos.x);
      vis.sprite.y = Math.round(pos.y);
      vis.sprite.zIndex = isoDepth(drawTx, drawTy, 0, 18);

      // Show physical rolled/pushed Trade Cart right in front of the NPC during staging!
      const showPushedCart =
        caveIdFilter === null && (v.activity === 'trade_hitch_animals' || v.activity === 'trade_load_cart');
      if (showPushedCart) {
        if (!vis.cartSprite) {
          const cs = new Sprite(this.cartFrames[0]);
          cs.anchor.set(0.5, 0.8);
          this.hostLayer.addChild(cs);
          vis.cartSprite = cs;
        }
        const fwdDx = v.facing === 'SE' ? 0.85 : v.facing === 'NW' ? -0.85 : 0;
        const fwdDy = v.facing === 'SW' ? 0.85 : v.facing === 'NE' ? -0.85 : 0;
        const ctx = drawTx + fwdDx * 0.95;
        const cty = drawTy + fwdDy * 0.95;
        const cPos = tileToScreen(ctx, cty, 0);
        const cBob = Math.abs(Math.sin(v.walkPhase + 0.4)) * 1.1;
        vis.cartSprite.visible = true;
        vis.cartSprite.texture = this.cartFrames[isMoving ? Math.abs(Math.floor(v.walkPhase * 2)) % this.cartFrames.length : 0];
        // Strict 1x integer unit scale (zero-mixel rule)
        vis.cartSprite.scale.set(flipX ? -1 : 1, 1);
        vis.cartSprite.tint = 0xffffff;
        vis.cartSprite.x = Math.round(cPos.x);
        vis.cartSprite.y = Math.round(cPos.y - cBob);
        vis.cartSprite.zIndex = isoDepth(ctx, cty, 0, 17);
      } else if (vis.cartSprite) {
        vis.cartSprite.visible = false;
      }

      vis.sprite.tint =
        v.hitFlashTimer > 0
          ? 0xff8a80
          : v.ailment
            ? 0xd4dca8
            : v.tintHex !== 0xffffff
              ? v.tintHex
              : v.duty === 'soldier'
                ? 0xf4e4dc
                : v.duty === 'guard'
                  ? 0xe0ecf8
                  : 0xffffff;

      const stageHeadH =
        v.lifeStage === 'baby' ? 22 : v.lifeStage === 'child' ? 32 : v.lifeStage === 'teenager' ? 42 : 48;
      const headY = Math.round(pos.y - stageHeadH);

      // 0. Duty Crest for Assigned Healers, Ranchers, Traders, Fishers, Guards & Soldiers
      if (
        v.status === 'resident' &&
        (v.duty === 'guard' ||
          v.duty === 'soldier' ||
          v.duty === 'scout' ||
          v.duty === 'healer' ||
          v.duty === 'rancher' ||
          v.duty === 'trader' ||
          v.duty === 'fisher') &&
        !v.carryItem &&
        !v.ailment
      ) {
        const cx = Math.round(pos.x);
        const cy = headY - 6;
        if (v.duty === 'soldier') {
          this.overlayGfx.poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy]).fill({ color: 0xc24a44 });
          this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: PALETTE.amberBase });
        } else if (v.duty === 'scout') {
          this.overlayGfx.poly([cx, cy - 6, cx + 5, cy + 4, cx, cy + 1, cx - 5, cy + 4]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 4, cx + 3.5, cy + 2.5, cx, cy, cx - 3.5, cy + 2.5]).fill({ color: 0xeab444 });
          this.overlayGfx.rect(cx - 1, cy - 2, 2, 2).fill({ color: 0x2e5e46 });
        } else if (v.duty === 'healer') {
          this.overlayGfx.rect(cx - 5, cy - 5, 10, 10).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(cx - 4, cy - 4, 8, 8).fill({ color: 0x2e5e46 });
          this.overlayGfx.rect(cx - 1, cy - 3, 2, 6).fill({ color: PALETTE.ivory });
          this.overlayGfx.rect(cx - 3, cy - 1, 6, 2).fill({ color: PALETTE.ivory });
        } else if (v.duty === 'rancher') {
          this.overlayGfx.poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy]).fill({ color: 0x72a44c });
          this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: PALETTE.amberBase });
        } else if (v.duty === 'trader') {
          this.overlayGfx.poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy]).fill({ color: 0xeab444 });
          this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: PALETTE.ivory });
        } else if (v.duty === 'fisher') {
          this.overlayGfx.poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy]).fill({ color: 0x528c94 });
          this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: 0x92c8c8 });
        } else {
          this.overlayGfx.rect(cx - 4, cy - 4, 8, 8).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(cx - 3, cy - 3, 6, 6).fill({ color: 0x4678a8 });
          this.overlayGfx.rect(cx - 1, cy - 2, 2, 2).fill({ color: PALETTE.ivory });
        }
      }

      // 0a. Heart crest for Player Spouse & tiny gold family pip for Player Children
      const isSpouse = v.status === 'resident' && isPlayerSpouseId(v.spouseId);
      const isPlayersKid =
        v.status === 'resident' && Boolean(v.parentIds?.some((pid) => isPlayerSpouseId(pid)));
      if (isSpouse && !v.carryItem && !v.ailment) {
        const hasDutyCrest =
          v.duty === 'guard' ||
          v.duty === 'soldier' ||
          v.duty === 'scout' ||
          v.duty === 'healer' ||
          v.duty === 'rancher' ||
          v.duty === 'trader' ||
          v.duty === 'fisher';
        const hx = Math.round(pos.x + (hasDutyCrest ? -9 : 0));
        const hy = headY - (hasDutyCrest ? 10 : 7);
        this.overlayGfx.rect(hx - 4, hy - 3, 8, 6).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(hx - 3, hy - 2, 2, 2).fill({ color: 0xc24a44 });
        this.overlayGfx.rect(hx + 1, hy - 2, 2, 2).fill({ color: 0xc24a44 });
        this.overlayGfx.rect(hx - 2, hy, 4, 2).fill({ color: 0xc24a44 });
        this.overlayGfx.rect(hx - 1, hy + 2, 2, 1).fill({ color: 0xc24a44 });
        this.overlayGfx.rect(hx - 2, hy - 2, 1, 1).fill({ color: PALETTE.amberBase });
      } else if (isPlayersKid && !v.carryItem && !v.ailment) {
        const kx = Math.round(pos.x);
        const ky = Math.round(headY - 5);
        this.overlayGfx.poly([kx, ky - 4, kx + 4, ky, kx, ky + 4, kx - 4, ky]).fill({ color: PALETTE.ink });
        this.overlayGfx.poly([kx, ky - 2, kx + 2, ky, kx, ky + 2, kx - 2, ky]).fill({ color: PALETTE.amberBase });
      }

      // 0b. Subtle 1x fishing rod & line when NPC Fisher is actively casting
      if (caveIdFilter === null && v.activity === 'fish_cast') {
        const fwdDx = v.facing === 'SE' || v.facing === 'NE' ? 1 : -1;
        const fwdDy = v.facing === 'NE' || v.facing === 'NW' ? -1 : 1;
        const hx = Math.round(pos.x + fwdDx * 6);
        const hy = Math.round(pos.y - 20);
        const tipX = Math.round(hx + fwdDx * 14);
        const tipY = Math.round(hy - 8);
        const bobX = Math.round(tipX + fwdDx * 10);
        const bobY = Math.round(pos.y + fwdDy * 8 + Math.sin(timeSec * 3 + v.tx) * 1.2);
        this.overlayGfx.moveTo(hx, hy).lineTo(tipX, tipY).stroke({ color: 0x6e4e38, width: 2 });
        this.overlayGfx.moveTo(tipX, tipY).lineTo(bobX, bobY).stroke({ color: PALETTE.ivory, width: 1, alpha: 0.85 });
        this.overlayGfx.rect(bobX - 1, bobY - 1, 3, 3).fill({ color: 0xc24a44 });
      }

      // 1. Captive Rescue Beacon (pulsing amber `!` over Elara at NE Bandit Scout Camp)
      if (v.status === 'captive') {
        const pulse = Math.round(Math.sin(timeSec * 5.2) * 2);
        const ex = Math.round(pos.x);
        const ey = headY - 6 + pulse;
        this.overlayGfx.rect(ex - 4, ey - 10, 8, 11).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(ex - 3, ey - 9, 6, 9).fill({ color: 0xeab444 });
        this.overlayGfx.rect(ex - 1, ey - 8, 2, 5).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(ex - 1, ey - 2, 2, 2).fill({ color: PALETTE.ink });
      }

      // 2. Wandering Traveler Visitor Beacon (warm ivory/gold welcome diamond)
      if (v.status === 'visiting') {
        const pulse = Math.round(Math.sin(timeSec * 4.2) * 1.8);
        const vx = Math.round(pos.x);
        const vy = headY - 7 + pulse;
        this.overlayGfx
          .poly([vx, vy - 5, vx + 5, vy, vx, vy + 5, vx - 5, vy])
          .fill({ color: PALETTE.ink });
        this.overlayGfx
          .poly([vx, vy - 3, vx + 3, vy, vx, vy + 3, vx - 3, vy])
          .fill({ color: 0x98c462 });
      }

      // 3. Visible Carried Material Bundle when Hauling / Gathering!
      if (v.carryItem && v.carryItem.count > 0) {
        const cx = Math.round(pos.x);
        const cy = headY - 3;
        const bundleColor =
          v.carryItem.itemId === 'timber_log'
            ? 0x9a6b46
            : v.carryItem.itemId === 'rough_stone'
              ? 0x9e9c8e
              : v.carryItem.itemId === 'iron_ore'
                ? 0x528c94
                : 0xc24a44;
        this.overlayGfx.rect(cx - 5, cy - 4, 10, 7).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 4, cy - 3, 8, 5).fill({ color: bundleColor });
        this.overlayGfx.rect(cx - 3, cy - 2, 6, 1).fill({ color: PALETTE.ivory });
      }

      // 4. Compact HP bar only when wounded (or afflicted)
      if (v.hp < v.maxHp || v.ailment) {
        const barW = 24;
        const barH = 4;
        const bx = Math.round(pos.x - barW / 2);
        const by = headY - 1;
        const fillW = Math.max(0, Math.round((v.hp / Math.max(1, v.maxHp)) * (barW - 2)));
        this.overlayGfx.rect(bx, by, barW, barH).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: 0x34363c });
        if (fillW > 0) {
          this.overlayGfx.rect(bx + 1, by + 1, fillW, barH - 2).fill({ color: v.ailment ? 0xeab444 : 0x72a44c });
        }
      }

      // 4b. Sickness / Injury Progress Bar & Pulsing Overhead Cross Beacon
      if (v.ailment) {
        const crit = v.ailment.progress >= 65;
        const pulse = Math.round(Math.sin(timeSec * (crit ? 8 : 5)) * 1.6);
        const cx = Math.round(pos.x);
        const cy = headY - 11 + pulse;
        const col = crit ? 0xc24a44 : 0xeab444;
        this.overlayGfx.rect(cx - 4, cy - 4, 8, 8).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(cx - 3, cy - 3, 6, 6).fill({ color: col });
        this.overlayGfx.rect(cx - 1, cy - 2, 2, 4).fill({ color: PALETTE.ivory });
        this.overlayGfx.rect(cx - 2, cy - 1, 4, 2).fill({ color: PALETTE.ivory });

        const barW = 24;
        const bx = Math.round(pos.x - barW / 2);
        const by = headY + 4;
        const fillW = Math.max(1, Math.round((v.ailment.progress / 100) * (barW - 2)));
        this.overlayGfx.rect(bx, by, barW, 3).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx + 1, by + 1, barW - 2, 1).fill({ color: 0x34363c });
        this.overlayGfx.rect(bx + 1, by + 1, fillW, 1).fill({ color: col });
      }

      // 4c. Gentle pulsing healing sparkle beside Healer actively treating a patient
      if (caveIdFilter === null && v.activity === 'heal_treat_patient') {
        const sx = Math.round(pos.x + Math.sin(timeSec * 4) * 7);
        const sy = Math.round(pos.y - 28 - ((timeSec * 14) % 12));
        this.overlayGfx.rect(sx - 1, sy - 3, 2, 6).fill({ color: 0x72a44c });
        this.overlayGfx.rect(sx - 3, sy - 1, 6, 2).fill({ color: PALETTE.ivory });
      }

      // 5. F3 Debug Hitbox Wireframe (cyan dashed-look ellipse at exact foot anchor)
      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 11, 5.5)
          .stroke({ color: 0x62d4ff, width: 1.5, alpha: 0.9 });
      }
    }
  }

  /** Collects warm hand-lantern lights & sparks for outdoor adult villagers during dusk/night. */
  collectNightLanterns(
    outLights: PointLightDesc[],
    outDots: Array<{ x: number; y: number; flicker?: number }>,
    villagers: readonly VillagerRecord[],
    camLeft: number,
    camRight: number,
    camTop: number,
    camBottom: number,
    emissiveStrength: number,
    timeSec: number,
  ): void {
    if (emissiveStrength <= 0.3) return;
    const strength = Math.min(1, (emissiveStrength - 0.3) / 0.52);
    for (let i = 0; i < villagers.length; i++) {
      const v = villagers[i];
      if (v.status === 'captive' || v.inCaveId || v.lifeStage === 'baby' || v.lifeStage === 'child') continue;
      if (v.activity === 'trade_caravan' || v.activity === 'trade_escort') continue;
      const vis = this.visuals.get(v.id);
      if (!vis) continue;
      const lx = vis.sprite.x + (v.facing === 'SW' || v.facing === 'NW' ? -8 : 8);
      const ly = vis.sprite.y - 20;
      if (lx < camLeft - 80 || lx > camRight + 80 || ly < camTop - 80 || ly > camBottom + 80) continue;
      const flick = 0.92 + Math.sin(timeSec * 7.1 + i * 2.1) * 0.08;
      outDots.push({ x: lx, y: ly, flicker: flick });
      outLights.push({
        x: lx,
        y: ly + 6,
        radius: 68,
        color: 0xffb85e,
        intensity: strength * 0.56 * flick,
      });
    }
  }
}
