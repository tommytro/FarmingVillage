import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import type { VillagerGender, VillagerRecord } from '../sim/villagers';

interface VillagerVisual {
  sprite: Sprite;
}

/**
 * Renders palette-locked Clear-Sky Highland 40 Male & Female Adult Villagers on `world.objectLayer`
 * with crisp 4-diagonal facing (SE/SW & NE/NW), grounded contact shadows, subtle walking bob,
 * rescue/visitor beacons, overhead carried-material bundles, and `F3` wireframe colliders.
 */
export class VillagerRenderer {
  private readonly textures: Record<VillagerGender, { se: Texture; ne: Texture }>;
  private readonly visuals = new Map<string, VillagerVisual>();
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
      caveIdFilter === null ? !v.inCaveId : v.inCaveId === caveIdFilter,
    );
    const activeIds = new Set(filtered.map((v) => v.id));
    for (const [id, vis] of this.visuals) {
      if (!activeIds.has(id)) {
        vis.sprite.removeFromParent();
        vis.sprite.destroy();
        this.visuals.delete(id);
      }
    }

    for (const v of filtered) {
      let vis = this.visuals.get(v.id);
      if (!vis) {
        const spr = new Sprite(this.textures[v.gender].se);
        // Align exact boots cleanly above shadow padding (49..50 / ~58..59 ≈ 0.84)
        spr.anchor.set(0.5, 0.84);
        this.hostLayer.addChild(spr);
        vis = { sprite: spr };
        this.visuals.set(v.id, vis);
      }

      const texPair = this.textures[v.gender];
      const useNE = v.facing === 'NE' || v.facing === 'NW';
      const flipX = v.facing === 'SW' || v.facing === 'NW';
      const stageScale =
        v.lifeStage === 'baby' ? 0.58 : v.lifeStage === 'child' ? 0.72 : v.lifeStage === 'teenager' ? 0.86 : 1.0;
      vis.sprite.texture = useNE ? texPair.ne : texPair.se;
      vis.sprite.scale.set(flipX ? -stageScale : stageScale, stageScale);

      const drawTx = caveIdFilter !== null ? v.caveTx : v.tx;
      const drawTy = caveIdFilter !== null ? v.caveTy : v.ty;
      const pos = tileToScreen(drawTx, drawTy, 0);
      const isMoving =
        v.status !== 'captive' &&
        (v.activity === 'haul_pickup' ||
          v.activity === 'haul_deliver' ||
          v.activity === 'gather_return' ||
          v.activity === 'cave_travel_to' ||
          v.activity === 'cave_return' ||
          v.activity === 'guard_fight' ||
          (caveIdFilter === null && Math.hypot(v.targetTx - v.tx, v.targetTy - v.ty) > 0.35));
      const bob = isMoving ? Math.abs(Math.sin(v.walkPhase)) * 1.9 : v.activity === 'cave_mine_inside' ? Math.abs(Math.sin(timeSec * 6.5)) * 1.4 : 0;
      vis.sprite.x = Math.round(pos.x);
      vis.sprite.y = Math.round(pos.y - bob);
      vis.sprite.zIndex = isoDepth(drawTx, drawTy, 0, 18);

      vis.sprite.tint =
        v.hitFlashTimer > 0
          ? 0xff8a80
          : v.tintHex !== 0xffffff
            ? v.tintHex
            : v.duty === 'soldier'
              ? 0xf4e4dc
              : v.duty === 'guard'
                ? 0xe0ecf8
                : 0xffffff;

      const headY = Math.round(pos.y - 48);

      // 0. Duty Crest for Assigned Village Guards (Cobalt Shield) & Garrison Soldiers (Crimson/Amber Crest)
      if (v.status === 'resident' && (v.duty === 'guard' || v.duty === 'soldier') && !v.carryItem) {
        const cx = Math.round(pos.x);
        const cy = headY - 6;
        if (v.duty === 'soldier') {
          this.overlayGfx.poly([cx, cy - 5, cx + 5, cy, cx, cy + 5, cx - 5, cy]).fill({ color: PALETTE.ink });
          this.overlayGfx.poly([cx, cy - 3, cx + 3, cy, cx, cy + 3, cx - 3, cy]).fill({ color: 0xc24a44 });
          this.overlayGfx.rect(cx - 1, cy - 1, 2, 2).fill({ color: PALETTE.amberBase });
        } else {
          this.overlayGfx.rect(cx - 4, cy - 4, 8, 8).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(cx - 3, cy - 3, 6, 6).fill({ color: 0x4678a8 });
          this.overlayGfx.rect(cx - 1, cy - 2, 2, 2).fill({ color: PALETTE.ivory });
        }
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

      // 4. Compact HP bar only when wounded
      if (v.hp < v.maxHp) {
        const barW = 24;
        const barH = 4;
        const bx = Math.round(pos.x - barW / 2);
        const by = headY - 1;
        const fillW = Math.max(0, Math.round((v.hp / Math.max(1, v.maxHp)) * (barW - 2)));
        this.overlayGfx.rect(bx, by, barW, barH).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: 0x34363c });
        if (fillW > 0) {
          this.overlayGfx.rect(bx + 1, by + 1, fillW, barH - 2).fill({ color: 0x72a44c });
        }
      }

      // 5. F3 Debug Hitbox Wireframe (cyan dashed-look ellipse at exact foot anchor)
      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 11, 5.5)
          .stroke({ color: 0x62d4ff, width: 1.5, alpha: 0.9 });
      }
    }
  }
}
