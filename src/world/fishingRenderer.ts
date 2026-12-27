import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE, type Season } from '../engine/palette';
import type { FishingManager } from '../sim/fishing';

/**
 * Renders palette-locked Clear-Sky Highland 40 Rowboats, active water Fishing Ripple Spots,
 * fishing line + bobber + bouncing `!` bite beacon, water wake pixels, and `F3` hitboxes.
 * Uses strict `1x` integer unit scale (`scale.x = ±1, scale.y = 1`, zero mixels).
 */
export class FishingRenderer {
  private readonly boatTexSE: Texture;
  private readonly boatTexNE: Texture;
  private readonly boatSprites = new Map<string, Sprite>();
  private readonly spotGfx = new Graphics();
  private readonly lineGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.boatTexSE = buildSpriteTextureFromImage(atlas.woodenRowboatSE, {
      shadow: { rx: 18, ry: 7.5, offsetX: 0, offsetY: 2, alpha: 0.24 },
    });
    this.boatTexNE = buildSpriteTextureFromImage(atlas.woodenRowboatNE, {
      shadow: { rx: 18, ry: 7.5, offsetX: 0, offsetY: 2, alpha: 0.24 },
    });
    this.spotGfx.zIndex = -90000;
    this.lineGfx.zIndex = 999996;
    this.hostLayer.addChild(this.spotGfx);
    this.hostLayer.addChild(this.lineGfx);
  }

  reattachToLayer(layer: Container): void {
    this.hostLayer = layer;
    if (!layer.children.includes(this.spotGfx)) layer.addChild(this.spotGfx);
    if (!layer.children.includes(this.lineGfx)) layer.addChild(this.lineGfx);
    for (const s of this.boatSprites.values()) {
      if (!layer.children.includes(s)) layer.addChild(s);
    }
  }

  sync(
    fishing: FishingManager,
    playerTx: number,
    playerTy: number,
    playerMoving: boolean,
    season: Season,
    timeSec: number,
    showDebugHitboxes: boolean,
    playerScreenX: number,
    playerScreenY: number,
  ): void {
    this.spotGfx.clear();
    this.lineGfx.clear();

    // 1. Active Fishing Ripple Spots (concentric crisp 1x water glints)
    for (const sp of fishing.spots) {
      if (!sp.active) continue;
      const p = tileToScreen(sp.tx, sp.ty, 0);
      if (Math.abs(p.x - playerScreenX) > 760 || Math.abs(p.y - playerScreenY) > 500) continue;
      const pulse = (sp.shimmerPhase % (Math.PI * 2)) / (Math.PI * 2);
      const rx = 5 + pulse * 11;
      const ry = rx * 0.48;
      const alpha = (1 - pulse) * (season === 'winter' ? 0.65 : 0.85);
      const ringCol = season === 'winter' ? PALETTE.ivory : PALETTE.waterLight;
      this.spotGfx
        .ellipse(Math.round(p.x), Math.round(p.y), Math.round(rx), Math.round(ry))
        .stroke({ color: ringCol, width: 1, alpha });
      if (pulse > 0.35 && pulse < 0.72) {
        const jumpY = Math.round(Math.sin(((pulse - 0.35) / 0.37) * Math.PI) * 5);
        this.spotGfx
          .rect(Math.round(p.x - 1), Math.round(p.y - jumpY - 1), 3, 2)
          .fill({ color: PALETTE.ivory, alpha: 0.9 });
      }
      if (sp.waterKind === 'lake' && sp.depth >= 0.36) {
        // Subtle second shimmer ring signaling rare deep-lake Salmon & Pike waters
        const r2 = 3 + ((pulse + 0.5) % 1) * 9;
        this.spotGfx
          .ellipse(Math.round(p.x), Math.round(p.y), Math.round(r2), Math.round(r2 * 0.48))
          .stroke({ color: 0x92c8c8, width: 1, alpha: 0.45 });
      }
      if (showDebugHitboxes) {
        this.spotGfx
          .ellipse(Math.round(p.x), Math.round(p.y), 14, 7)
          .stroke({ color: 0x92c8c8, width: 1, alpha: 0.85 });
      }
    }

    // 2. Moored & Boarded Highland Rowboats
    const activeIds = new Set(fishing.boats.map((b) => b.id));
    for (const [id, spr] of this.boatSprites) {
      if (!activeIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.boatSprites.delete(id);
      }
    }

    for (const b of fishing.boats) {
      let spr = this.boatSprites.get(b.id);
      if (!spr) {
        spr = new Sprite(this.boatTexSE);
        spr.anchor.set(0.5, 0.62);
        this.hostLayer.addChild(spr);
        this.boatSprites.set(b.id, spr);
      }

      const useNE = b.facing === 'NE' || b.facing === 'NW';
      const flipX = b.facing === 'SW' || b.facing === 'NW';
      spr.texture = useNE ? this.boatTexNE : this.boatTexSE;
      spr.scale.set(flipX ? -1 : 1, 1);

      const isBoarded = fishing.boardedBoatId === b.id;
      const p = tileToScreen(b.tx, b.ty, 0);
      const bob = Math.sin(b.bobPhase) * (isBoarded ? 1.1 : 1.4);
      spr.x = Math.round(p.x);
      spr.y = Math.round(p.y + bob);
      spr.zIndex = isoDepth(b.tx, b.ty, 0, isBoarded ? 19 : 17);

      // Gentle wake ripple pixels behind a moving boarded Rowboat
      if (isBoarded && playerMoving) {
        const wakePhase = Math.round(Math.sin(timeSec * 12) * 3);
        const dirX = b.facing === 'SE' || b.facing === 'NE' ? -14 : 14;
        this.spotGfx
          .rect(Math.round(p.x + dirX - 4), Math.round(p.y + 6 + wakePhase * 0.3), 8, 1)
          .fill({ color: PALETTE.ivory, alpha: 0.72 });
        this.spotGfx
          .rect(Math.round(p.x + dirX * 1.4 - 6), Math.round(p.y + 9 - wakePhase * 0.3), 12, 1)
          .fill({ color: PALETTE.waterLight, alpha: 0.55 });
      }

      // Subtle moored beacon diamond so unboarded Rowboats read clearly
      if (!isBoarded) {
        const bx = Math.round(p.x);
        const by = Math.round(p.y - 26 + Math.sin(timeSec * 3.1 + b.bobPhase) * 1.2);
        this.lineGfx.poly([bx, by - 4, bx + 4, by, bx, by + 4, bx - 4, by]).fill({ color: PALETTE.ink });
        this.lineGfx.poly([bx, by - 2, bx + 2, by, bx, by + 2, bx - 2, by]).fill({ color: 0x92c8c8 });
      }

      if (showDebugHitboxes) {
        this.lineGfx
          .ellipse(Math.round(p.x), Math.round(p.y), 24, 11)
          .stroke({ color: 0x4678a8, width: 1.5, alpha: 0.95 });
      }
    }

    // 3. Active Fishing Line, Bobber, Splash Ripples & `!` Bite Beacon
    const s = fishing.session;
    if (!s) return;

    const pScr = tileToScreen(playerTx, playerTy, 0);
    const handX = Math.round(pScr.x + 8);
    const handY = Math.round(pScr.y - 20);
    const bobScr = tileToScreen(s.bobberTx, s.bobberTy, 0);
    const castT = s.phase === 'casting' ? Math.min(1, s.timer / 0.25) : 1;
    const bobX = Math.round(handX + (bobScr.x - handX) * castT);
    const bobDip =
      s.phase === 'biting'
        ? Math.sin(timeSec * 28) * 3.5 + 2
        : s.phase === 'reeling'
          ? Math.sin(timeSec * 18) * 2.2
          : Math.sin(timeSec * 3.8) * 1.2;
    const arcLift = s.phase === 'casting' ? Math.sin(castT * Math.PI) * 24 : 0;
    const bobY = Math.round(handY + (bobScr.y - handY) * castT - arcLift + bobDip);

    // Fishing line (slight natural sag when waiting, taut when biting/reeling)
    const midX = Math.round((handX + bobX) * 0.5);
    const midY = Math.round((handY + bobY) * 0.5 + (s.phase === 'waiting' ? 8 : s.phase === 'casting' ? -6 : 1));
    const lineCol = s.rodItemId === 'highland_fishing_rod' ? 0x92c8c8 : PALETTE.ivory;
    this.lineGfx
      .moveTo(handX, handY)
      .lineTo(midX, midY)
      .lineTo(bobX, bobY)
      .stroke({ color: lineCol, width: 1, alpha: 0.92 });

    // Bobber ripples on the water
    if (s.phase !== 'casting') {
      const rFreq = s.phase === 'biting' || s.phase === 'reeling' ? 7 : 2.5;
      const rPulse = (timeSec * rFreq) % 1;
      const rx = 4 + rPulse * (s.phase === 'biting' ? 14 : 9);
      this.spotGfx
        .ellipse(Math.round(bobScr.x), Math.round(bobScr.y), Math.round(rx), Math.round(rx * 0.48))
        .stroke({ color: PALETTE.ivory, width: 1, alpha: (1 - rPulse) * 0.85 });
    }

    // Crisp 1x red/ivory cork bobber
    this.lineGfx.rect(bobX - 2, bobY - 3, 5, 6).fill({ color: PALETTE.ink });
    this.lineGfx.rect(bobX - 1, bobY - 2, 3, 2).fill({ color: 0xc24a44 });
    this.lineGfx.rect(bobX - 1, bobY, 3, 2).fill({ color: PALETTE.ivory });

    // Bouncing golden `!` bite beacon!
    if (s.phase === 'biting') {
      const pulse = Math.round(Math.sin(timeSec * 18) * 2.5);
      const ex = bobX;
      const ey = bobY - 14 + pulse;
      this.lineGfx.rect(ex - 4, ey - 10, 8, 11).fill({ color: PALETTE.ink });
      this.lineGfx.rect(ex - 3, ey - 9, 6, 9).fill({ color: PALETTE.amberBase });
      this.lineGfx.rect(ex - 1, ey - 8, 2, 5).fill({ color: PALETTE.ink });
      this.lineGfx.rect(ex - 1, ey - 2, 2, 2).fill({ color: PALETTE.ink });
    }
  }
}
