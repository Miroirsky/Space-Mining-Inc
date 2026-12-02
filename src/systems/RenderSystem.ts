import { Container, Sprite, Texture } from 'pixi.js';
import { GameConfig } from '../core/GameConfig';
import { Asteroid } from '../entities/Asteroid';
import {
  PixelArt,
  type DynamicPixelBuffer,
  type PixelSpriteAssets,
} from '../rendering/PixelArt';
import { Renderer, type ViewportMetrics } from '../rendering/Renderer';
import type { ExplosionParticle } from './ExplosionSystem';
import type { InputState } from './InputSystem';
import { World } from '../world/World';

interface AsteroidRenderView {
  readonly container: Container;
  readonly movingPixelsContainer: Container;
  settledSprite: Sprite;
  buffer: DynamicPixelBuffer;
  readonly movingPixelSprites: Sprite[];
  activeMovingSpriteCount: number;
  syncedSettledCount: number;
  syncedLayoutRevision: number;
}

/**
 * Synchronizes world state to PixiJS display objects (starfield, multiple procedural asteroids,
 * player ship, pixel-art impact explosions, and cursor reticle).
 * Strictly read-only with respect to gameplay entities and simulation systems.
 */
export class RenderSystem {
  private readonly renderer: Renderer;
  private readonly assets: PixelSpriteAssets;

  private readonly asteroidsLayer = new Container();
  private readonly asteroidViews = new Map<number, AsteroidRenderView>();
  private readonly activeAsteroidIds = new Set<number>();

  private readonly explosionsLayer = new Container();
  private readonly explosionSprites: Sprite[] = [];
  private activeExplosionSpriteCount = 0;

  private readonly shipContainer = new Container();
  private readonly shipSprite: Sprite;
  private readonly thrusterSprite: Sprite;
  private readonly reticleSprite: Sprite;

  private starfieldSprite: Sprite | null = null;
  private starfieldTexture: Texture | null = null;
  private unsubscribeResize: (() => void) | null = null;
  private elapsedSeconds = 0;

  constructor(renderer: Renderer) {
    this.renderer = renderer;
    this.assets = PixelArt.createCoreAssets(GameConfig.palette);

    // Thruster sits right behind the rear engine nozzle of the 19x19 ship sprite.
    this.thrusterSprite = new Sprite(this.assets.thrusterFrames[0]);
    this.thrusterSprite.anchor.set(1, 0.5);
    this.thrusterSprite.position.set(-7, 0);
    this.thrusterSprite.visible = false;

    this.shipSprite = new Sprite(this.assets.shipTexture);
    this.shipSprite.anchor.set(0.5, 0.5);

    this.shipContainer.addChild(this.thrusterSprite, this.shipSprite);

    // Layer order: asteroids -> player ship -> luminous impact explosions.
    this.renderer.worldLayer.addChild(
      this.asteroidsLayer,
      this.shipContainer,
      this.explosionsLayer,
    );

    this.reticleSprite = new Sprite(this.assets.reticleTexture);
    this.reticleSprite.anchor.set(0.5, 0.5);
    this.reticleSprite.visible = false;
    this.renderer.overlayLayer.addChild(this.reticleSprite);

    this.rebuildStarfield(this.renderer.getMetrics());
    this.unsubscribeResize = this.renderer.onResize((metrics) => {
      this.rebuildStarfield(metrics);
    });
  }

  public update(
    world: World,
    input: InputState,
    dt: number,
    explosionParticles: readonly ExplosionParticle[] = [],
  ): void {
    this.elapsedSeconds += dt;

    this.syncAsteroids(world);
    this.syncExplosions(world, explosionParticles);

    const ship = world.ship;
    const screenPos = world.camera.worldToScreen(ship.position);

    this.shipContainer.position.set(screenPos.x, screenPos.y);
    this.shipContainer.rotation = ship.rotation;
    this.shipContainer.scale.set(world.camera.zoom);

    if (ship.isThrusting && ship.thrustLevel > 0.02) {
      this.thrusterSprite.visible = true;
      const frameIndex = Math.floor(this.elapsedSeconds * 18) % 2;
      this.thrusterSprite.texture =
        this.assets.thrusterFrames[frameIndex === 0 ? 0 : 1];
      const scaleX = 0.65 + ship.thrustLevel * 0.45;
      this.thrusterSprite.scale.set(scaleX, 1);
    } else {
      this.thrusterSprite.visible = false;
    }

    if (input.hasPointerInteracted) {
      this.reticleSprite.visible = true;
      this.reticleSprite.position.set(
        Math.round(input.pointerScreenPosition.x),
        Math.round(input.pointerScreenPosition.y),
      );
    }

    this.renderer.renderFrame();
  }

  public destroy(): void {
    if (this.unsubscribeResize) {
      this.unsubscribeResize();
      this.unsubscribeResize = null;
    }

    if (this.starfieldTexture) {
      this.starfieldTexture.destroy(true);
      this.starfieldTexture = null;
    }

    for (const view of this.asteroidViews.values()) {
      this.destroyAsteroidView(view);
    }
    this.asteroidViews.clear();

    this.assets.shipTexture.destroy(true);
    this.assets.thrusterFrames[0].destroy(true);
    this.assets.thrusterFrames[1].destroy(true);
    this.assets.reticleTexture.destroy(true);
    this.assets.unitPixelTexture.destroy(true);
  }

  private syncAsteroids(world: World): void {
    const asteroids = world.asteroids.getAll();
    this.activeAsteroidIds.clear();

    for (let i = 0; i < asteroids.length; i++) {
      const asteroid = asteroids[i]!;
      if (!asteroid.active) {
        continue;
      }
      this.activeAsteroidIds.add(asteroid.generationId);
      this.syncSingleAsteroid(world, asteroid);
    }

    // Clean up GPU textures & containers for asteroids removed via destruction, splitting, or fusion.
    for (const [id, view] of this.asteroidViews) {
      if (!this.activeAsteroidIds.has(id)) {
        this.destroyAsteroidView(view);
        this.asteroidViews.delete(id);
      }
    }
  }

  private syncSingleAsteroid(world: World, asteroid: Asteroid): void {
    let view = this.asteroidViews.get(asteroid.generationId);
    let bufferNeedsUpload = false;

    if (!view) {
      view = this.createAsteroidView(asteroid);
      this.asteroidViews.set(asteroid.generationId, view);
      bufferNeedsUpload = true;
    } else if (view.buffer.width !== asteroid.gridSide) {
      view.buffer.texture.destroy(true);
      view.buffer = PixelArt.createDynamicBuffer(
        asteroid.gridSide,
        asteroid.gridSide,
      );
      view.settledSprite.texture = view.buffer.texture;
      view.syncedSettledCount = 0;
      view.syncedLayoutRevision = asteroid.pixelLayoutRevision;
      bufferNeedsUpload = true;
    }

    const screenPos = world.camera.worldToScreen(asteroid.position);
    view.container.position.set(screenPos.x, screenPos.y);
    view.container.scale.set(world.camera.zoom);

    if (view.syncedLayoutRevision !== asteroid.pixelLayoutRevision) {
      view.buffer.rgba.fill(0);
      this.writeSettledSlice(view.buffer, asteroid, 0);
      view.syncedSettledCount = asteroid.settledPixels.length;
      view.syncedLayoutRevision = asteroid.pixelLayoutRevision;
      bufferNeedsUpload = true;
    } else if (view.syncedSettledCount < asteroid.settledPixels.length) {
      this.writeSettledSlice(view.buffer, asteroid, view.syncedSettledCount);
      view.syncedSettledCount = asteroid.settledPixels.length;
      bufferNeedsUpload = true;
    }

    if (bufferNeedsUpload) {
      view.buffer.source.update();
    }

    // Sync pooled sprites for in-flight pixels during `GENERATING`.
    const moving = asteroid.movingPixels;
    const neededCount = moving.length;

    while (view.movingPixelSprites.length < neededCount) {
      const sprite = new Sprite(this.assets.unitPixelTexture);
      sprite.anchor.set(0.5, 0.5);
      view.movingPixelsContainer.addChild(sprite);
      view.movingPixelSprites.push(sprite);
    }

    for (let i = 0; i < neededCount; i++) {
      const pixel = moving[i]!;
      const sprite = view.movingPixelSprites[i]!;
      sprite.visible = true;
      sprite.tint = pixel.color;
      sprite.position.set(pixel.x, pixel.y);
    }

    for (let i = neededCount; i < view.activeMovingSpriteCount; i++) {
      const sprite = view.movingPixelSprites[i];
      if (sprite) {
        sprite.visible = false;
      }
    }

    view.activeMovingSpriteCount = neededCount;
  }

  private createAsteroidView(asteroid: Asteroid): AsteroidRenderView {
    const container = new Container();
    const movingPixelsContainer = new Container();
    const buffer = PixelArt.createDynamicBuffer(
      asteroid.gridSide,
      asteroid.gridSide,
    );
    const settledSprite = new Sprite(buffer.texture);
    settledSprite.anchor.set(0.5, 0.5);

    container.addChild(settledSprite, movingPixelsContainer);
    this.asteroidsLayer.addChild(container);

    return {
      container,
      movingPixelsContainer,
      settledSprite,
      buffer,
      movingPixelSprites: [],
      activeMovingSpriteCount: 0,
      syncedSettledCount: 0,
      syncedLayoutRevision: asteroid.pixelLayoutRevision,
    };
  }

  private destroyAsteroidView(view: AsteroidRenderView): void {
    this.asteroidsLayer.removeChild(view.container);
    view.container.destroy({ children: true });
    view.buffer.texture.destroy(true);
  }

  /**
   * Renders crisp integer-snapped pixel-art explosion particles and debris shards
   * using a pooled array of `1x1` nearest-neighbor sprites.
   */
  private syncExplosions(
    world: World,
    particles: readonly ExplosionParticle[],
  ): void {
    const count = particles.length;

    while (this.explosionSprites.length < count) {
      const sprite = new Sprite(this.assets.unitPixelTexture);
      sprite.anchor.set(0.5, 0.5);
      this.explosionsLayer.addChild(sprite);
      this.explosionSprites.push(sprite);
    }

    const camera = world.camera;
    const camX = camera.position.x;
    const camY = camera.position.y;
    const zoom = camera.zoom;
    const halfW = camera.getViewportWidth() * 0.5;
    const halfH = camera.getViewportHeight() * 0.5;

    for (let i = 0; i < count; i++) {
      const p = particles[i]!;
      const sprite = this.explosionSprites[i]!;
      const sx = (p.x - camX) * zoom + halfW;
      const sy = (p.y - camY) * zoom + halfH;

      sprite.visible = true;
      sprite.position.set(Math.round(sx), Math.round(sy));
      sprite.scale.set(p.pixelSize * zoom);
      sprite.tint = p.color;
      sprite.alpha = p.alpha;
    }

    for (let i = count; i < this.activeExplosionSpriteCount; i++) {
      const sprite = this.explosionSprites[i];
      if (sprite) {
        sprite.visible = false;
      }
    }

    this.activeExplosionSpriteCount = count;
  }

  private writeSettledSlice(
    buffer: DynamicPixelBuffer,
    asteroid: Asteroid,
    startIndex: number,
  ): void {
    const { rgba, width, height } = buffer;
    const half = asteroid.gridHalfExtent;
    const settled = asteroid.settledPixels;

    for (let i = startIndex; i < settled.length; i++) {
      const px = settled[i]!;
      const tx = px.x + half;
      const ty = px.y + half;
      if (tx < 0 || tx >= width || ty < 0 || ty >= height) {
        continue;
      }
      const offset = (ty * width + tx) * 4;
      rgba[offset] = (px.color >> 16) & 0xff;
      rgba[offset + 1] = (px.color >> 8) & 0xff;
      rgba[offset + 2] = px.color & 0xff;
      rgba[offset + 3] = 255;
    }
  }

  private rebuildStarfield(metrics: ViewportMetrics): void {
    const { internalWidth: width, internalHeight: height } = metrics;
    const rgba = new Uint8Array(width * height * 4);
    const palette = GameConfig.palette;

    const bgR = (palette.spaceVoid >> 16) & 0xff;
    const bgG = (palette.spaceVoid >> 8) & 0xff;
    const bgB = palette.spaceVoid & 0xff;

    const navyR = (palette.deepNavy >> 16) & 0xff;
    const navyG = (palette.deepNavy >> 8) & 0xff;
    const navyB = palette.deepNavy & 0xff;

    const centerX = width * 0.5;
    const centerY = height * 0.5;
    const maxRadiusSq = centerX * centerX + centerY * centerY;

    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x - centerX;
        const dy = y - centerY;
        const distRatio = Math.min(1, (dx * dx + dy * dy) / maxRadiusSq);
        const band = Math.floor((1 - distRatio) * 4) / 4;
        const blend = band * 0.45;

        const idx = (y * width + x) * 4;
        rgba[idx] = Math.round(bgR + (navyR - bgR) * blend);
        rgba[idx + 1] = Math.round(bgG + (navyG - bgG) * blend);
        rgba[idx + 2] = Math.round(bgB + (navyB - bgB) * blend);
        rgba[idx + 3] = 255;
      }
    }

    const starCount = Math.max(
      24,
      Math.round(
        ((width * height) / 10000) * GameConfig.starfield.densityPer10kPixels,
      ),
    );

    let rngState = GameConfig.starfield.seed >>> 0;
    const nextRandom = (): number => {
      rngState = (rngState * 1664525 + 1013904223) >>> 0;
      return rngState / 0x100000000;
    };

    const starColors = [
      palette.starDim,
      palette.starDim,
      palette.starMid,
      palette.starCyan,
      palette.accentCyan,
    ];

    for (let i = 0; i < starCount; i++) {
      const sx = Math.floor(nextRandom() * width);
      const sy = Math.floor(nextRandom() * height);
      const roll = nextRandom();
      const colorHex =
        roll < 0.5
          ? starColors[0]!
          : roll < 0.78
            ? starColors[2]!
            : roll < 0.94
              ? starColors[3]!
              : starColors[4]!;

      const idx = (sy * width + sx) * 4;
      rgba[idx] = (colorHex >> 16) & 0xff;
      rgba[idx + 1] = (colorHex >> 8) & 0xff;
      rgba[idx + 2] = colorHex & 0xff;
      rgba[idx + 3] = 255;
    }

    const nextTexture = PixelArt.textureFromRgbaBuffer(rgba, width, height);

    if (!this.starfieldSprite) {
      this.starfieldSprite = new Sprite(nextTexture);
      this.renderer.backgroundLayer.addChild(this.starfieldSprite);
    } else {
      this.starfieldSprite.texture = nextTexture;
    }

    if (this.starfieldTexture) {
      this.starfieldTexture.destroy(true);
    }
    this.starfieldTexture = nextTexture;
  }
}
