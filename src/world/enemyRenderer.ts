import { Container, Graphics, Sprite, type Texture } from 'pixi.js';
import { buildSpriteTextureFromImage, type RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { ENEMY_DEFS, type EnemyInstance, type EnemyKind } from '../sim/enemies';

interface EnemyVisual {
  sprite: Sprite;
}

/**
 * Renders palette-locked Clear-Sky Highland 40 Wild Animals & Bandit Scouts on `world.objectLayer`
 * with crisp directional mirroring (SE/SW & NE/NW), grounded shadows, telegraphed attack glints,
 * parried stagger stars, overhead HP bars (when damaged), and `F3` wireframe hitboxes!
 */
export class EnemyRenderer {
  private readonly textures: Record<EnemyKind, { se: Texture; ne: Texture }>;
  private readonly visuals = new Map<string, EnemyVisual>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.textures = {
      wild_boar: {
        se: buildSpriteTextureFromImage(atlas.enemyBoarSE, {
          shadow: { rx: 14, ry: 6, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
        ne: buildSpriteTextureFromImage(atlas.enemyBoarNE, {
          shadow: { rx: 14, ry: 6, offsetX: 0, offsetY: -1, alpha: 0.34 },
        }),
      },
      highland_wolf: {
        se: buildSpriteTextureFromImage(atlas.enemyWolfSE, {
          shadow: { rx: 14, ry: 6, offsetX: 0, offsetY: -1, alpha: 0.32 },
        }),
        ne: buildSpriteTextureFromImage(atlas.enemyWolfNE, {
          shadow: { rx: 14, ry: 6, offsetX: 0, offsetY: -1, alpha: 0.32 },
        }),
      },
      bandit_scout: {
        se: buildSpriteTextureFromImage(atlas.enemyBanditSE, {
          shadow: { rx: 10, ry: 4.5, offsetX: 0, offsetY: -1, alpha: 0.36 },
        }),
        ne: buildSpriteTextureFromImage(atlas.enemyBanditNE, {
          shadow: { rx: 10, ry: 4.5, offsetX: 0, offsetY: -1, alpha: 0.36 },
        }),
      },
    };
    this.overlayGfx.zIndex = 999998;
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

  sync(enemies: readonly EnemyInstance[], timeSec: number, showDebugHitboxes: boolean): void {
    this.overlayGfx.clear();

    for (const e of enemies) {
      let vis = this.visuals.get(e.id);
      if (!vis) {
        const spr = new Sprite(this.textures[e.kind].se);
        // Align exact boots/hooves above shadow padding (bandit: 50/59 ≈ 0.83, boar/wolf: 34/44 ≈ 0.77)
        spr.anchor.set(0.5, e.kind === 'bandit_scout' ? 0.83 : 0.77);
        this.hostLayer.addChild(spr);
        vis = { sprite: spr };
        this.visuals.set(e.id, vis);
      }

      if (e.state === 'dead') {
        vis.sprite.visible = false;
        continue;
      }

      vis.sprite.visible = true;
      const texPair = this.textures[e.kind];
      const useNE = e.facing === 'NE' || e.facing === 'NW';
      const flipX = e.facing === 'SW' || e.facing === 'NW';
      vis.sprite.texture = useNE ? texPair.ne : texPair.se;
      vis.sprite.scale.x = flipX ? -1 : 1;

      const pos = tileToScreen(e.tx, e.ty, 0);
      const bob =
        e.state === 'patrol' || e.state === 'chase' || e.state === 'returning' || e.state === 'lunge'
          ? Math.abs(Math.sin(e.walkPhase)) * 2.2
          : 0;
      vis.sprite.x = Math.round(pos.x);
      vis.sprite.y = Math.round(pos.y - bob);
      vis.sprite.zIndex = isoDepth(e.tx, e.ty, 0, 19);

      // Tint feedback: crisp hit flash, amber-crimson attack windup glow, or stunned golden tint!
      if (e.hitFlashTimer > 0) {
        vis.sprite.tint = 0xff8a80;
      } else if (e.state === 'windup') {
        const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.05, e.windupDuration));
        vis.sprite.tint = prog > 0.65 ? 0xffb49a : 0xffe6a8;
      } else if (e.state === 'staggered') {
        vis.sprite.tint = 0xdce8ff;
      } else {
        vis.sprite.tint = 0xffffff;
      }

      const headY = Math.round(pos.y - (e.kind === 'bandit_scout' ? 46 : 32));

      // 1. Telegraphed Attack Windup Warning (`!` glint + expanding parry ring right before strike!)
      if (e.state === 'windup') {
        const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.05, e.windupDuration));
        const col = prog > 0.6 ? 0xc24a44 : 0xeab444;
        const ringR = Math.round(7 + (1 - prog) * 10);
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), ringR, Math.round(ringR * 0.5))
          .stroke({ color: col, width: 1.5, alpha: 0.85 });
        // Crisp pixel exclamation mark above enemy head
        const ex = Math.round(pos.x);
        const ey = headY - 8;
        this.overlayGfx.rect(ex - 2, ey - 8, 4, 8).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(ex - 1, ey - 7, 2, 5).fill({ color: col });
        this.overlayGfx.rect(ex - 1, ey - 1, 2, 2).fill({ color: PALETTE.ivory });
      }

      // 2. Parried Stagger Dizzy Stars (clear cue: land your 1.75x CRIT counter-strike now!)
      if (e.state === 'staggered') {
        for (let s = 0; s < 3; s++) {
          const ang = timeSec * 6.5 + (s * Math.PI * 2) / 3;
          const sx = Math.round(pos.x + Math.cos(ang) * 9);
          const sy = Math.round(headY - 4 + Math.sin(ang) * 3.5);
          this.overlayGfx.rect(sx - 1, sy - 1, 3, 3).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(sx, sy, 1, 1).fill({ color: PALETTE.amberBase });
        }
      }

      // 3. Compact Overhead Enemy HP Bar (only shown once damaged or actively staggered!)
      if (e.hp < e.maxHp || e.state === 'staggered') {
        const barW = 28;
        const barH = 4;
        const bx = Math.round(pos.x - barW / 2);
        const by = headY - 1;
        const fillW = Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * (barW - 2)));
        this.overlayGfx.rect(bx, by, barW, barH).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: 0x34363c });
        if (fillW > 0) {
          this.overlayGfx
            .rect(bx + 1, by + 1, fillW, barH - 2)
            .fill({ color: e.state === 'staggered' ? PALETTE.amberBase : 0xc24a44 });
        }
      }

      // 4. Optional F3 Debug Hitbox Wireframe
      if (showDebugHitboxes) {
        const def = ENEMY_DEFS[e.kind];
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), def.colliderRx, def.colliderRy)
          .stroke({ color: 0xff5a52, width: 1, alpha: 0.95 });
      }
    }
  }
}
