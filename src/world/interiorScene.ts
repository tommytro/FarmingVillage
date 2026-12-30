import { Container, Graphics, Sprite } from 'pixi.js';
import { buildAllVillagerAnimSets, type VillagerStageAnimAtlas } from '../art/entityAnimations';
import type { FacingDir } from '../art/playerSprites';
import { buildSpriteTextureFromImage, type RawImageAtlas, type SpriteKey } from '../art/spriteLoader';
import type { CameraBounds } from '../engine/camera';
import { isoDepth, tileToScreen } from '../engine/iso';
import { PALETTE } from '../engine/palette';
import { PixelBuffer } from '../engine/pixelCanvas';
import { setSpriteShadowProfile, type PointLightDesc, type SceneAmbientOverride } from './lightingSystem';
import type { VillagerGender, VillagerLifeStage } from '../sim/villagers';

export interface InteriorResidentDisplay {
  id: string;
  name: string;
  gender: VillagerGender;
  lifeStage: VillagerLifeStage;
  tintHex: number;
  isPlayerSpouse: boolean;
  isPlayerChild: boolean;
}

const SMALL_HOUSE_RESIDENT_SLOTS: readonly { tx: number; ty: number }[] = [
  { tx: 3.45, ty: 2.15 },
  { tx: 2.85, ty: 2.65 },
  { tx: 3.15, ty: 3.75 },
  { tx: 4.15, ty: 4.05 },
];

/** Shared minimal movement/collision contract implemented by both WorldMap and InteriorScene */
export interface WalkableWorld {
  getElevationAt(tx: number, ty: number): number;
  resolveMovement(targetTx: number, targetTy: number, fromTx?: number, fromTy?: number): { tx: number; ty: number };
}

export interface InteriorObstacleRect {
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
}

export interface InteriorInteractable {
  id: string;
  label: string;
  tx: number;
  ty: number;
  radius: number;
  action: 'exit' | 'open_pack' | 'inspect_bed' | 'open_chest' | 'inspect_hearth';
}

export interface InteriorRoomDef {
  id: string;
  name: string;
  textureKey: SpriteKey;
  /** Offset placing tile (0, 0) cleanly onto the interior room's North floor corner */
  originOffsetX: number;
  originOffsetY: number;
  /** Walkable isometric tile bounds inside the room walls */
  minTx: number;
  maxTx: number;
  minTy: number;
  maxTy: number;
  /** Where the player spawns upon entering */
  spawnTx: number;
  spawnTy: number;
  spawnFacing: FacingDir;
  /** Solid furniture rectangles in interior tile coordinates */
  obstacles: InteriorObstacleRect[];
  /** Interactive furniture & exit points (all require pressing E / Interact!) */
  interactables: InteriorInteractable[];
}

/**
 * Adventurer's Camp Tent Interior (`tent_interior.png`, 247x214):
 * Pixel-measured directly from tent_interior_ruler.png with North corner at (116, 94)
 * and verified live against the F3 hitbox wireframe overlay.
 * - Walkable floor: tx in [0.35..4.70] (NW wall -> SE parted exit curtains), ty in [0.35..3.05] (NE pole -> SW wall)
 * - Sleeping bag + pillow: snug along NW wall (tx <= 1.52)
 * - Hanging backpack: along NE pole at (1.95, 0.48)
 * - Exit Tent doorway: centered dead-center between the parted SE curtains above the doormat (4.55, 1.35) — requires pressing E!
 */
export const TENT_INTERIOR_DEF: InteriorRoomDef = {
  id: 'camp-tent',
  name: "Adventurer's Tent",
  textureKey: 'tentInterior',
  originOffsetX: -116,
  originOffsetY: -94,
  minTx: 0.35,
  maxTx: 4.7,
  minTy: 0.35,
  maxTy: 3.05,
  spawnTx: 3.55,
  spawnTy: 1.5,
  spawnFacing: 'NW',
  obstacles: [
    // Brick-red wool sleeping bag & ivory pillow neatly along the NW wall
    { minTx: 0.0, maxTx: 1.52, minTy: 0.2, maxTy: 3.05 },
  ],
  interactables: [
    {
      id: 'tent-exit',
      label: 'Exit Tent',
      tx: 4.55,
      ty: 1.35,
      radius: 0.85,
      action: 'exit',
    },
    {
      id: 'tent-pack',
      label: 'Open Hanging Pack',
      tx: 1.95,
      ty: 0.48,
      radius: 0.72,
      action: 'open_pack',
    },
    {
      id: 'tent-bedroll',
      label: 'Inspect Sleeping Bag',
      tx: 1.65,
      ty: 1.8,
      radius: 0.72,
      action: 'inspect_bed',
    },
  ],
};

/**
 * Upgraded Large Expedition Tent Interior (`large_tent_interior.png`, 282x248):
 * Pixel-measured directly from scratch/large_tent_interior_ruler.png with North corner at (132, 108).
 * Noticeably roomier floor (`tx: 0.35..5.25, ty: 0.35..3.65`), plus a wooden Camp Chest & glowing Lantern Crate!
 */
export const LARGE_TENT_INTERIOR_DEF: InteriorRoomDef = {
  id: 'large-tent',
  name: 'Large Expedition Tent',
  textureKey: 'largeTentInterior',
  originOffsetX: -132,
  originOffsetY: -108,
  minTx: 0.35,
  maxTx: 5.25,
  minTy: 0.35,
  maxTy: 3.65,
  spawnTx: 4.05,
  spawnTy: 2.3,
  spawnFacing: 'NW',
  obstacles: [
    // Brick-red wool sleeping bag & ivory pillow along the NW wall
    { minTx: 0.0, maxTx: 1.55, minTy: 0.25, maxTy: 3.35 },
    // Wooden Camp Chest & glowing Lantern Crate along the NE/East wall
    { minTx: 3.05, maxTx: 5.35, minTy: 0.0, maxTy: 1.35 },
  ],
  interactables: [
    {
      id: 'large-tent-exit',
      label: 'Exit Large Tent',
      tx: 5.1,
      ty: 2.25,
      radius: 0.85,
      action: 'exit',
    },
    {
      id: 'large-tent-pack',
      label: 'Open Hanging Pack',
      tx: 1.85,
      ty: 0.5,
      radius: 0.75,
      action: 'open_pack',
    },
    {
      id: 'large-tent-bedroll',
      label: 'Inspect Sleeping Bag',
      tx: 1.75,
      ty: 2.05,
      radius: 0.72,
      action: 'inspect_bed',
    },
    {
      id: 'large-tent-chest',
      label: 'Open Camp Chest',
      tx: 3.65,
      ty: 1.55,
      radius: 0.78,
      action: 'open_chest',
    },
  ],
};

/**
 * Small Highland House Interior (`small_house_interior.png`, 320x268):
 * Pixel-measured directly from scratch/small_house_interior_ruler.png with North corner at (160, 108).
 * Cozy timber & lime-plaster home with wooden bed, storage chest, crackling stone hearth, lantern table & SE doorway!
 */
export const SMALL_HOUSE_INTERIOR_DEF: InteriorRoomDef = {
  id: 'small-house',
  name: 'Small Highland House',
  textureKey: 'smallHouseInterior',
  originOffsetX: -160,
  originOffsetY: -108,
  minTx: 0.4,
  maxTx: 5.35,
  minTy: 0.4,
  maxTy: 5.15,
  spawnTx: 4.15,
  spawnTy: 2.85,
  spawnFacing: 'NW',
  obstacles: [
    // Wooden bed along the NW-West wall (including front footboard posts)
    { minTx: 0.0, maxTx: 2.45, minTy: 1.85, maxTy: 5.2 },
    // Nightstand & firewood basket along the NW wall
    { minTx: 0.0, maxTx: 1.35, minTy: 0.25, maxTy: 2.1 },
    // Storage chest, stone hearth fireplace & lantern table along the NE wall
    { minTx: 0.3, maxTx: 5.45, minTy: 0.0, maxTy: 1.55 },
  ],
  interactables: [
    {
      id: 'house-exit',
      label: 'Exit House',
      tx: 5.35,
      ty: 2.65,
      radius: 0.9,
      action: 'exit',
    },
    {
      id: 'house-chest',
      label: 'Open Storage Chest',
      tx: 1.55,
      ty: 1.85,
      radius: 0.8,
      action: 'open_chest',
    },
    {
      id: 'house-hearth',
      label: 'Warm by Hearth',
      tx: 3.25,
      ty: 1.85,
      radius: 0.85,
      action: 'inspect_hearth',
    },
    {
      id: 'house-bed',
      label: 'Inspect Bed',
      tx: 2.45,
      ty: 3.35,
      radius: 0.8,
      action: 'inspect_bed',
    },
  ],
};

function buildInteriorWarmGlow(): Sprite {
  const w = 220;
  const h = 130;
  const buf = new PixelBuffer(w, h);
  const cx = w / 2;
  const cy = h / 2;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const d = Math.hypot((x - cx) / 104, (y - cy) / 58);
      if (d >= 1) continue;
      buf.px(x, y, PALETTE.amberBase, Math.pow(1 - d, 1.8) * 0.34);
    }
  }
  const spr = new Sprite(buf.toTexture());
  spr.anchor.set(0.5, 0.5);
  spr.blendMode = 'add';
  return spr;
}

/**
 * Reusable Separate Interior Room Scene (`interior:<buildingId>`).
 * Every building in the game (tent, cottages, workshops, healer's hut, tavern, manor)
 * plugs directly into this scene class so exteriors stay compact while interiors feel roomy!
 */
export class InteriorScene implements WalkableWorld {
  readonly def: InteriorRoomDef;
  readonly root = new Container();
  readonly shadowLayer = new Container();
  readonly objectLayer = new Container();
  readonly glowLayer = new Container();
  readonly cameraBounds: CameraBounds;

  private readonly debugLayer = new Graphics();
  private readonly residentOverlayGfx = new Graphics();
  private readonly residentAnims: VillagerStageAnimAtlas;
  private readonly residentVisuals = new Map<string, Sprite>();
  private renderedResidents: Array<{ info: InteriorResidentDisplay; tx: number; ty: number }> = [];
  private readonly warmGlow: Sprite;
  private readonly hearthGlow: Sprite | null = null;
  private readonly hearthPos: { x: number; y: number } | null = null;
  private readonly hearthFxGfx = new Graphics();
  showDebugHitboxes = false;

  constructor(atlas: RawImageAtlas, def: InteriorRoomDef) {
    this.def = def;
    this.objectLayer.sortableChildren = true;
    this.residentAnims = buildAllVillagerAnimSets(atlas);

    const roomTex = buildSpriteTextureFromImage(atlas[def.textureKey]);
    const roomSprite = new Sprite(roomTex);
    roomSprite.anchor.set(0, 0);
    roomSprite.x = def.originOffsetX;
    roomSprite.y = def.originOffsetY;

    const centerPos = tileToScreen((def.minTx + def.maxTx) / 2, (def.minTy + def.maxTy) / 2, 0);
    this.warmGlow = buildInteriorWarmGlow();
    this.warmGlow.x = centerPos.x;
    this.warmGlow.y = centerPos.y - 6;
    this.warmGlow.alpha = 0;
    this.glowLayer.addChild(this.warmGlow);

    if (def.id === 'small-house') {
      const hPos = tileToScreen(3.25, 1.15, 0);
      this.hearthPos = { x: Math.round(hPos.x), y: Math.round(hPos.y - 16) };
      this.hearthGlow = buildInteriorWarmGlow();
      this.hearthGlow.scale.set(0.65, 0.72);
      this.hearthGlow.x = this.hearthPos.x;
      this.hearthGlow.y = this.hearthPos.y;
      this.hearthGlow.alpha = 0.65;
      this.glowLayer.addChild(this.hearthGlow);
    }

    this.root.addChild(roomSprite);
    this.root.addChild(this.shadowLayer);
    this.root.addChild(this.objectLayer);
    this.hearthFxGfx.zIndex = 999995;
    this.debugLayer.zIndex = 1000000;
    this.residentOverlayGfx.zIndex = 999996;
    this.objectLayer.addChild(this.hearthFxGfx);
    this.objectLayer.addChild(this.residentOverlayGfx);
    this.objectLayer.addChild(this.debugLayer);

    // Center camera snugly on the isometric interior cutaway (shifted slightly up to clear the bottom Quickbar!)
    const roomCenterX = def.originOffsetX + roomTex.width / 2;
    const roomCenterY = def.originOffsetY + roomTex.height / 2 + 16;
    this.cameraBounds = {
      minX: roomCenterX,
      maxX: roomCenterX,
      minY: roomCenterY,
      maxY: roomCenterY,
    };
  }

  getElevationAt(_tx: number, _ty: number): number {
    return 0;
  }

  resolveMovement(targetTx: number, targetTy: number): { tx: number; ty: number } {
    let tx = Math.max(this.def.minTx, Math.min(this.def.maxTx, targetTx));
    let ty = Math.max(this.def.minTy, Math.min(this.def.maxTy, targetTy));

    // Resolve smooth push-out against interior furniture (e.g. sleeping bag along NW wall)
    for (const obs of this.def.obstacles) {
      if (tx > obs.minTx && tx < obs.maxTx && ty > obs.minTy && ty < obs.maxTy) {
        const dLeft = tx - obs.minTx;
        const dRight = obs.maxTx - tx;
        const dTop = ty - obs.minTy;
        const dBot = obs.maxTy - ty;
        const m = Math.min(dLeft, dRight, dTop, dBot);
        if (m === dRight) tx = obs.maxTx;
        else if (m === dBot) ty = obs.maxTy;
        else if (m === dLeft) tx = obs.minTx;
        else ty = obs.minTy;
      }
    }

    return { tx, ty };
  }

  syncResidents(
    residents: readonly InteriorResidentDisplay[],
    playerTx: number,
    playerTy: number,
    timeSec: number,
  ): void {
    this.residentOverlayGfx.clear();
    const list = this.def.id === 'small-house' ? residents.slice(0, SMALL_HOUSE_RESIDENT_SLOTS.length) : [];
    const activeIds = new Set(list.map((r) => r.id));
    for (const [id, spr] of this.residentVisuals) {
      if (!activeIds.has(id)) {
        spr.removeFromParent();
        spr.destroy();
        this.residentVisuals.delete(id);
      }
    }
    this.renderedResidents = [];
    for (let i = 0; i < list.length; i++) {
      const info = list[i];
      const slot = SMALL_HOUSE_RESIDENT_SLOTS[i];
      const animSet = this.residentAnims[info.lifeStage][info.gender];
      let spr = this.residentVisuals.get(info.id);
      if (!spr) {
        spr = new Sprite(animSet.idle.SE[0]);
        spr.anchor.set(0.5, animSet.anchorY);
        setSpriteShadowProfile(spr, { kind: 'standard', contactRx: 9, contactRy: 4.2 });
        this.objectLayer.addChild(spr);
        this.residentVisuals.set(info.id, spr);
      }
      const dxP = playerTx - slot.tx;
      const dyP = playerTy - slot.ty;
      const faceDir: FacingDir =
        dyP < -0.25 ? (dxP < 0 ? 'NW' : 'NE') : dxP < 0 ? 'SW' : 'SE';
      const idSeed = info.id.charCodeAt(info.id.length - 1) * 1.4 + i * 1.1;
      const blinkPhase = (timeSec + idSeed) % 4.4;
      if ((faceDir === 'SE' || faceDir === 'SW') && blinkPhase > 4.25) {
        spr.texture = animSet.idleBlink[faceDir];
      } else {
        const frames = animSet.idle[faceDir];
        spr.texture = frames[Math.floor(timeSec * 2.5 + idSeed) % frames.length];
      }
      spr.anchor.set(0.5, animSet.anchorY);
      spr.scale.set(1, 1);
      spr.tint = info.tintHex !== 0xffffff ? info.tintHex : 0xffffff;
      const pos = tileToScreen(slot.tx, slot.ty, 0);
      spr.x = Math.round(pos.x);
      spr.y = Math.round(pos.y);
      spr.zIndex = isoDepth(slot.tx, slot.ty, 0, 18);
      this.renderedResidents.push({ info, tx: slot.tx, ty: slot.ty });

      const headH =
        info.lifeStage === 'baby' ? 22 : info.lifeStage === 'child' ? 32 : info.lifeStage === 'teenager' ? 42 : 46;
      const headY = Math.round(pos.y - headH);
      if (info.isPlayerSpouse) {
        const cx = Math.round(pos.x);
        const cy = headY - 4;
        this.residentOverlayGfx.rect(cx - 4, cy - 3, 8, 6).fill({ color: PALETTE.ink });
        this.residentOverlayGfx.rect(cx - 3, cy - 2, 2, 2).fill({ color: 0xc24a44 });
        this.residentOverlayGfx.rect(cx + 1, cy - 2, 2, 2).fill({ color: 0xc24a44 });
        this.residentOverlayGfx.rect(cx - 2, cy, 4, 2).fill({ color: 0xc24a44 });
        this.residentOverlayGfx.rect(cx - 1, cy + 2, 2, 1).fill({ color: 0xc24a44 });
        this.residentOverlayGfx.rect(cx - 2, cy - 2, 1, 1).fill({ color: PALETTE.amberBase });
      } else if (info.isPlayerChild) {
        const cx = Math.round(pos.x);
        const cy = headY - 4;
        this.residentOverlayGfx
          .poly([cx, cy - 4, cx + 4, cy, cx, cy + 4, cx - 4, cy])
          .fill({ color: PALETTE.ink });
        this.residentOverlayGfx
          .poly([cx, cy - 2, cx + 2, cy, cx, cy + 2, cx - 2, cy])
          .fill({ color: PALETTE.amberBase });
      }
      if (this.showDebugHitboxes) {
        this.residentOverlayGfx
          .ellipse(Math.round(pos.x), Math.round(pos.y), 9, 4.5)
          .stroke({ color: 0x62d4ff, width: 1, alpha: 0.9 });
      }
    }
    void playerTy;
  }

  findNearbyResident(tx: number, ty: number, radius = 0.95): InteriorResidentDisplay | null {
    let best: InteriorResidentDisplay | null = null;
    let bestD = radius;
    for (const r of this.renderedResidents) {
      const d = Math.hypot(tx - r.tx, ty - r.ty);
      if (d <= bestD) {
        bestD = d;
        best = r.info;
      }
    }
    return best;
  }

  findNearbyInteractable(tx: number, ty: number): InteriorInteractable | null {
    let best: InteriorInteractable | null = null;
    let bestDist = Infinity;
    for (const item of this.def.interactables) {
      const d = Math.hypot(tx - item.tx, ty - item.ty);
      if (d <= item.radius && d < bestDist) {
        bestDist = d;
        best = item;
      }
    }
    return best;
  }

  update(emissiveStrength: number, timeSec: number, playerScreenX: number, playerScreenY: number): void {
    const flicker = 0.92 + Math.sin(timeSec * 5.2) * 0.05;
    // Restrained post-multiply bloom accent (deferred lightmap carves the main cozy room glow!)
    this.warmGlow.alpha = emissiveStrength * flicker * 0.38;

    // Flickering Small House fireplace hearth glow + rising 1px amber embers
    this.hearthFxGfx.clear();
    if (this.hearthGlow && this.hearthPos) {
      const hFlicker = 0.86 + Math.sin(timeSec * 9.5) * 0.08 + Math.sin(timeSec * 16.2) * 0.05;
      this.hearthGlow.alpha = (0.24 + emissiveStrength * 0.22) * hFlicker;
      for (let i = 0; i < 4; i++) {
        const rise = (timeSec * 14 + i * 4.5) % 18;
        const ex = Math.round(this.hearthPos.x + Math.sin(timeSec * 5 + i * 1.7) * 5);
        const ey = Math.round(this.hearthPos.y + 4 - rise);
        this.hearthFxGfx.rect(ex, ey, 1, 1).fill({
          color: i % 2 === 0 ? PALETTE.ivory : PALETTE.amberBase,
          alpha: Math.max(0, 0.8 * (1 - rise / 18)),
        });
      }
    }

    this.debugLayer.clear();
    if (this.showDebugHitboxes) {
      // Cyan: Walkable floor diamond inside tent walls
      const p0 = tileToScreen(this.def.minTx, this.def.minTy, 0);
      const p1 = tileToScreen(this.def.maxTx, this.def.minTy, 0);
      const p2 = tileToScreen(this.def.maxTx, this.def.maxTy, 0);
      const p3 = tileToScreen(this.def.minTx, this.def.maxTy, 0);
      this.debugLayer
        .poly([p0.x, p0.y, p1.x, p1.y, p2.x, p2.y, p3.x, p3.y])
        .stroke({ color: 0x52c8e8, width: 1, alpha: 0.9 });

      // Yellow: Solid interior furniture (sleeping bag + pillow)
      for (const obs of this.def.obstacles) {
        const o0 = tileToScreen(obs.minTx, obs.minTy, 0);
        const o1 = tileToScreen(obs.maxTx, obs.minTy, 0);
        const o2 = tileToScreen(obs.maxTx, obs.maxTy, 0);
        const o3 = tileToScreen(obs.minTx, obs.maxTy, 0);
        this.debugLayer
          .poly([o0.x, o0.y, o1.x, o1.y, o2.x, o2.y, o3.x, o3.y])
          .stroke({ color: 0xeab444, width: 1, alpha: 0.9 });
      }

      // Orange: Interactable E-trigger circles (Exit doorway curtains, Hanging Pack, Sleeping Bag)
      for (const item of this.def.interactables) {
        const pos = tileToScreen(item.tx, item.ty, 0);
        const col = item.action === 'exit' ? 0xff7733 : 0xd888ff;
        this.debugLayer
          .ellipse(pos.x, pos.y, item.radius * 24, item.radius * 12)
          .stroke({ color: col, width: 1, alpha: 0.9 });
      }

      // Green: Player boots collider
      this.debugLayer
        .ellipse(playerScreenX, playerScreenY, 7, 3.5)
        .stroke({ color: 0x62f28a, width: 1, alpha: 1 });
    }
  }

  getInteriorAmbient(emissiveStrength: number): SceneAmbientOverride {
    const dim = emissiveStrength * 0.28;
    return {
      ambientRgb: [0.76 - dim, 0.72 - dim, 0.70 - dim * 0.8],
      shadowColor: 0x221a1e,
      shadowAlpha: 0.42,
      penumbra: 0.45,
    };
  }

  collectPointLights(
    out: PointLightDesc[],
    emissiveStrength: number,
    timeSec: number,
    exteriorAmbientHex: number,
    exteriorDaylight: number,
  ): void {
    const flick = 0.92 + Math.sin(timeSec * 6.2) * 0.05;
    out.push({
      x: this.warmGlow.x,
      y: this.warmGlow.y,
      radius: 170,
      color: 0xffc67c,
      intensity: (0.22 + emissiveStrength * 0.56) * flick,
    });
    if (this.hearthPos) {
      const hFlick = 0.88 + Math.sin(timeSec * 9.5) * 0.07 + Math.sin(timeSec * 16.2) * 0.05;
      out.push({
        x: this.hearthPos.x,
        y: this.hearthPos.y + 8,
        radius: 148 * (0.94 + hFlick * 0.06),
        color: 0xff9f4e,
        intensity: (0.58 + emissiveStrength * 0.38) * hFlick,
      });
    }
    if (exteriorDaylight > 0.12) {
      const doorPos = tileToScreen(this.def.spawnTx, this.def.spawnTy, 0);
      out.push({
        x: doorPos.x,
        y: doorPos.y,
        radius: 112,
        color: exteriorAmbientHex,
        intensity: exteriorDaylight * 0.42,
      });
    }
  }

  /** Helper so Player zIndex stays clean inside interior scenes */
  static playerDepth(tx: number, ty: number): number {
    return isoDepth(tx, ty, 0, 20);
  }
}
