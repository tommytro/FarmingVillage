import { Container, Graphics, Sprite } from 'pixi.js';
import { buildAllEnemyAnimSets, type EnemyAnimSet } from '../art/entityAnimations';
import type { RawImageAtlas } from '../art/spriteLoader';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import type { FriendlyProjectile } from '../sim/defenseCombat';
import { ENEMY_DEFS, type EnemyInstance, type EnemyKind, type EnemyProjectile } from '../sim/enemies';
import { setSpriteShadowProfile } from './lightingSystem';

interface EnemyVisual {
  sprite: Sprite;
}

/**
 * Renders palette-locked Clear-Sky Highland 40 Wild Animals, Bandit Scouts, Bandit Swordsmen,
 * Bandit Archers (plus flying ranged arrows!), and the larger Bandit King Boss on `world.objectLayer`
 * with crisp directional mirroring (SE/SW & NE/NW), grounded shadows, telegraphed attack glints,
 * parried stagger stars, overhead HP / Boss bars, and `F3` wireframe hitboxes!
 */
export class EnemyRenderer {
  private readonly textures: Record<EnemyKind, EnemyAnimSet>;
  private readonly visuals = new Map<string, EnemyVisual>();
  private readonly overlayGfx = new Graphics();
  private hostLayer: Container;

  constructor(atlas: RawImageAtlas, hostLayer: Container) {
    this.hostLayer = hostLayer;
    this.textures = buildAllEnemyAnimSets(atlas);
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

  sync(
    enemies: readonly EnemyInstance[],
    timeSec: number,
    showDebugHitboxes: boolean,
    projectiles: readonly EnemyProjectile[] = [],
    friendlyProjectiles: readonly FriendlyProjectile[] = [],
    getElevationAt?: (tx: number, ty: number) => number,
  ): void {
    this.overlayGfx.clear();

    const activeIds = new Set(enemies.map((e) => e.id));
    for (const [id, vis] of this.visuals) {
      if (!activeIds.has(id)) {
        vis.sprite.removeFromParent();
        vis.sprite.destroy();
        this.visuals.delete(id);
      }
    }

    for (const e of enemies) {
      const def = ENEMY_DEFS[e.kind];
      const animSet = this.textures[e.kind];
      let vis = this.visuals.get(e.id);
      if (!vis) {
        const spr = new Sprite(animSet.idle.SE[0]);
        spr.anchor.set(0.5, animSet.anchorY);
        const rx = def.isBoss ? 17 : e.kind === 'cave_spider' || e.kind === 'wild_boar' || e.kind === 'highland_wolf' ? 12 : e.kind === 'cave_slime' ? 9 : 10;
        setSpriteShadowProfile(spr, { kind: 'standard', contactRx: rx, contactRy: rx * 0.46 });
        this.hostLayer.addChild(spr);
        vis = { sprite: spr };
        this.visuals.set(e.id, vis);
      }

      if (e.state === 'dead') {
        vis.sprite.visible = false;
        continue;
      }

      vis.sprite.visible = true;
      // Pre-mirrored directional textures -> keep scale.x positive!
      vis.sprite.scale.set(1, 1);

      const idSeed = e.id.charCodeAt(e.id.length - 1) * 1.3;
      if (e.state === 'windup') {
        const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.05, e.windupDuration));
        const frames = animSet.windup[e.facing];
        vis.sprite.texture = frames[Math.min(frames.length - 1, Math.floor(prog * frames.length))];
      } else if (e.state === 'lunge') {
        const frames = animSet.attack[e.facing];
        vis.sprite.texture = frames[Math.floor(timeSec * 8) % frames.length];
      } else if (e.state === 'staggered') {
        const frames = animSet.stagger[e.facing];
        vis.sprite.texture = frames[Math.floor(timeSec * 8) % frames.length];
      } else if (e.state === 'patrol' || e.state === 'chase' || e.state === 'returning') {
        const frames = animSet.move[e.facing];
        vis.sprite.texture = frames[Math.abs(Math.floor(e.walkPhase * 1.5)) % frames.length];
      } else {
        const frames = animSet.idle[e.facing];
        vis.sprite.texture = frames[Math.floor(timeSec * 2.8 + idSeed) % frames.length];
      }

      const z = getElevationAt ? getElevationAt(e.tx, e.ty) : 0;
      const pos = tileToScreen(e.tx, e.ty, z);
      vis.sprite.x = Math.round(pos.x);
      vis.sprite.y = Math.round(pos.y);
      vis.sprite.zIndex = isoDepth(e.tx, e.ty, z, def.isBoss ? 21 : 19);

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

      const headY = Math.round(
        pos.y -
          (e.kind === 'crystal_golem'
            ? 76
            : e.kind === 'frostpeak_champion'
              ? 72
              : e.kind === 'dread_warlord'
                ? 70
                : e.kind === 'bandit_king'
                  ? 66
                  : e.kind === 'goblin_warchief' || e.kind === 'briar_captain'
                    ? 62
                    : e.kind === 'bandit_knight'
                      ? 56
                      : e.kind === 'cave_broodmother'
                        ? 48
                        : e.kind === 'cave_goblin'
                          ? 42
                          : e.kind === 'cave_spider'
                            ? 30
                            : e.kind === 'cave_slime'
                              ? 28
                              : e.kind === 'wild_boar' || e.kind === 'highland_wolf'
                                ? 32
                                : 46),
      );

      // 1. Telegraphed Attack Windup Warning (`!` glint + expanding parry/dodge ring!)
      if (e.state === 'windup') {
        const prog = 1 - Math.max(0, e.stateTimer / Math.max(0.05, e.windupDuration));
        const col = prog > 0.6 ? 0xc24a44 : 0xeab444;
        const ringR = Math.round((def.isBoss ? 11 : 7) + (1 - prog) * (def.isBoss ? 14 : 10));
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), ringR, Math.round(ringR * 0.5))
          .stroke({ color: col, width: def.isBoss ? 2 : 1.5, alpha: 0.88 });
        const ex = Math.round(pos.x);
        const ey = headY - 8;
        this.overlayGfx.rect(ex - 2, ey - 8, 4, 8).fill({ color: PALETTE.ink });
        this.overlayGfx.rect(ex - 1, ey - 7, 2, 5).fill({ color: col });
        this.overlayGfx.rect(ex - 1, ey - 1, 2, 2).fill({ color: PALETTE.ivory });
      }

      // 2. Parried Stagger Dizzy Stars
      if (e.state === 'staggered') {
        for (let s = 0; s < 3; s++) {
          const ang = timeSec * 6.5 + (s * Math.PI * 2) / 3;
          const sx = Math.round(pos.x + Math.cos(ang) * (def.isBoss ? 12 : 9));
          const sy = Math.round(headY - 4 + Math.sin(ang) * 3.5);
          this.overlayGfx.rect(sx - 1, sy - 1, 3, 3).fill({ color: PALETTE.ink });
          this.overlayGfx.rect(sx, sy, 1, 1).fill({ color: PALETTE.amberBase });
        }
      }

      // 3. Overhead HP Bar (always visible in golden Boss style for the Bandit King, or when damaged/staggered!)
      if (def.isBoss || e.hp < e.maxHp || e.state === 'staggered') {
        const barW = def.isBoss ? 46 : 28;
        const barH = def.isBoss ? 6 : 4;
        const bx = Math.round(pos.x - barW / 2);
        const by = headY - (def.isBoss ? 3 : 1);
        const fillW = Math.max(0, Math.round((e.hp / Math.max(1, e.maxHp)) * (barW - 2)));
        this.overlayGfx.rect(bx, by, barW, barH).fill({ color: def.isBoss ? 0xeab444 : PALETTE.ink });
        this.overlayGfx.rect(bx + 1, by + 1, barW - 2, barH - 2).fill({ color: 0x1e2024 });
        if (fillW > 0) {
          this.overlayGfx
            .rect(bx + 1, by + 1, fillW, barH - 2)
            .fill({ color: e.state === 'staggered' ? PALETTE.amberBase : 0xc24a44 });
        }
      }

      // 4. Optional F3 Debug Hitbox Wireframe
      if (showDebugHitboxes) {
        this.overlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), def.colliderRx, def.colliderRy)
          .stroke({ color: def.isBoss ? 0xf6d878 : 0xff5a5a, width: def.isBoss ? 1.8 : 1.2, alpha: 0.92 });
      }
    }

    // 5. Render Physical Flying Bandit Archer Arrows & Crossbowman Heavy Bolts!
    for (const p of projectiles) {
      const trailScale = p.isBolt ? 0.045 : 0.065;
      const head = tileToScreen(p.tx, p.ty, 0);
      const tail = tileToScreen(p.tx - p.vx * trailScale, p.ty - p.vy * trailScale, 0);
      const hx = Math.round(head.x);
      const hy = Math.round(head.y - 18);
      const tx = Math.round(tail.x);
      const ty = Math.round(tail.y - 18);
      // Ground shadow dot directly beneath projectile
      this.overlayGfx.ellipse(hx, Math.round(head.y), 3, 1.5).fill({ color: PALETTE.ink, alpha: 0.35 });
      // Dark outline + steel bolt or wooden arrow shaft + bright ivory tip + brass/crimson tail fin
      this.overlayGfx.moveTo(tx, ty).lineTo(hx, hy).stroke({ color: PALETTE.ink, width: p.isBolt ? 4 : 3.5 });
      this.overlayGfx
        .moveTo(tx, ty)
        .lineTo(hx, hy)
        .stroke({ color: p.isBolt ? 0x8ea0b2 : 0xc09266, width: p.isBolt ? 2 : 1.5 });
      this.overlayGfx.rect(hx - 1, hy - 1, 3, 3).fill({ color: PALETTE.ivory });
      this.overlayGfx.rect(tx - 1, ty - 1, 2, 2).fill({ color: p.isBolt ? PALETTE.amberBase : 0xc24a44 });
    }

    // 6. Render Friendly Watchtower Arrows & Heavy Ballista Siege Bolts!
    for (const p of friendlyProjectiles) {
      const trailScale = p.isBolt ? 0.05 : 0.065;
      const head = tileToScreen(p.tx, p.ty, 0);
      const tail = tileToScreen(p.tx - p.vx * trailScale, p.ty - p.vy * trailScale, 0);
      const hx = Math.round(head.x);
      const hy = Math.round(head.y - 22);
      const tx = Math.round(tail.x);
      const ty = Math.round(tail.y - 22);
      this.overlayGfx.ellipse(hx, Math.round(head.y), 3, 1.5).fill({ color: PALETTE.ink, alpha: 0.3 });
      this.overlayGfx.moveTo(tx, ty).lineTo(hx, hy).stroke({ color: PALETTE.ink, width: p.isBolt ? 4.5 : 3.5 });
      this.overlayGfx
        .moveTo(tx, ty)
        .lineTo(hx, hy)
        .stroke({ color: p.isBolt ? 0x92c8c8 : PALETTE.amberBase, width: p.isBolt ? 2.2 : 1.6 });
      this.overlayGfx.rect(hx - 1, hy - 1, 3, 3).fill({ color: PALETTE.ivory });
      this.overlayGfx.rect(tx - 1, ty - 1, 2, 2).fill({ color: 0x4678a8 });
    }
  }
}
