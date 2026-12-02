import { Container, Sprite, Texture } from 'pixi.js';
import { GameConfig } from '../core/GameConfig';
import { Asteroid } from '../entities/Asteroid';
import {
  PixelArt,
  type DynamicPixelBuffer,
  type PixelSpriteAssets,
} from '../rendering/PixelArt';
import { Renderer, type ViewportMetrics } from '../rendering/Renderer';
import type { InputState } from './InputSystem';
import { World } from '../world/World';

/**
 * Synchronizes world state to PixiJS sprites (starfield, procedural asteroid, ship, cursor reticle).
 * Strictly read-only with respect to gameplay entities and generation algorithms.
 */
export class RenderSystem {
  private readonly renderer: Renderer;
  private readonly assets: PixelSpriteAssets;

  private readonly asteroidContainer = new Container();
  private readonly movingPixelsContainer = new Container();
  private asteroidSettledSprite: Sprite | null = null;
  private asteroidBuffer: DynamicPixelBuffer | null = null;
  private readonly movingPixelSprites: Sprite[] = [];
  private activeMovingSpriteCount = 0;
  private renderedGenerationId: number | null = null;
  private syncedSettledCount = 0;
  private syncedLayoutRevision = -1;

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

    this.asteroidContainer.visible = false;
    this.asteroidContainer.addChild(this.movingPixelsContainer);

    // Thruster sits right behind the rear engine nozzle of the 19x19 ship sprite.
    this.thrusterSprite = new Sprite(this.assets.thrusterFrames[0]);
    this.thrusterSprite.anchor.set(1, 0.5);
    this.thrusterSprite.position.set(-7, 0);
    this.thrusterSprite.visible = false;

    this.shipSprite = new Sprite(this.assets.shipTexture);
    this.shipSprite.anchor.set(0.5, 0.5);

    this.shipContainer.addChild(this.thrusterSprite, this.shipSprite);

    // Asteroid sits behind the player ship in world space.
    this.renderer.worldLayer.addChild(
      this.asteroidContainer,
      this.shipContainer,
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

  public update(world: World, input: InputState, dt: number): void {
    this.elapsedSeconds += dt;

    this.syncAsteroid(world);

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

    if (this.asteroidBuffer) {
      this.asteroidBuffer.texture.destroy(true);
      this.asteroidBuffer = null;
    }

    this.assets.shipTexture.destroy(true);
    this.assets.thrusterFrames[0].destroy(true);
    this.assets.thrusterFrames[1].destroy(true);
    this.assets.reticleTexture.destroy(true);
    this.assets.unitPixelTexture.destroy(true);
  }

  /**
   * Incrementally synchronizes settled permanent pixels into a single nearest-neighbor
   * GPU buffer texture, and renders simultaneously moving pixels via a reusable sprite pool.
   */
  private syncAsteroid(world: World): void {
    const asteroid = world.asteroid;
    if (!asteroid) {
      this.asteroidContainer.visible = false;
      return;
    }

    this.asteroidContainer.visible = true;
    const asteroidScreenPos = world.camera.worldToScreen(asteroid.position);
    this.asteroidContainer.position.set(
      asteroidScreenPos.x,
      asteroidScreenPos.y,
    );
    this.asteroidContainer.scale.set(world.camera.zoom);

    let bufferNeedsUpload = false;

    if (
      this.renderedGenerationId !== asteroid.generationId ||
      !this.asteroidBuffer ||
      this.asteroidBuffer.width !== asteroid.gridSide
    ) {
      this.prepareAsteroidBuffer(asteroid);
      this.renderedGenerationId = asteroid.generationId;
      this.syncedSettledCount = 0;
      this.syncedLayoutRevision = asteroid.pixelLayoutRevision;
      bufferNeedsUpload = true;
    }

    const buffer = this.asteroidBuffer;
    if (buffer) {
      if (this.syncedLayoutRevision !== asteroid.pixelLayoutRevision) {
        // Pixels relocated (compression) or were removed (impact destruction): redraw remaining pixels.
        buffer.rgba.fill(0);
        this.writeSettledSlice(buffer, asteroid, 0);
        this.syncedSettledCount = asteroid.settledPixels.length;
        this.syncedLayoutRevision = asteroid.pixelLayoutRevision;
        bufferNeedsUpload = true;
      } else if (this.syncedSettledCount < asteroid.settledPixels.length) {
        // Incremental append during procedural generation.
        this.writeSettledSlice(buffer, asteroid, this.syncedSettledCount);
        this.syncedSettledCount = asteroid.settledPixels.length;
        bufferNeedsUpload = true;
      }

      if (bufferNeedsUpload) {
        buffer.source.update();
      }
    }

    // Sync pooled sprites for all simultaneously moving pixels.
    const moving = asteroid.movingPixels;
    const neededCount = moving.length;

    while (this.movingPixelSprites.length < neededCount) {
      const sprite = new Sprite(this.assets.unitPixelTexture);
      sprite.anchor.set(0.5, 0.5);
      this.movingPixelsContainer.addChild(sprite);
      this.movingPixelSprites.push(sprite);
    }

    for (let i = 0; i < neededCount; i++) {
      const pixel = moving[i]!;
      const sprite = this.movingPixelSprites[i]!;
      sprite.visible = true;
      sprite.tint = pixel.color;
      sprite.position.set(pixel.x, pixel.y);
    }

    for (let i = neededCount; i < this.activeMovingSpriteCount; i++) {
      const sprite = this.movingPixelSprites[i];
      if (sprite) {
        sprite.visible = false;
      }
    }

    this.activeMovingSpriteCount = neededCount;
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

  private prepareAsteroidBuffer(asteroid: Asteroid): void {
    const side = asteroid.gridSide;

    if (
      this.asteroidBuffer &&
      this.asteroidBuffer.width === side &&
      this.asteroidBuffer.height === side
    ) {
      this.asteroidBuffer.rgba.fill(0);
      return;
    }

    if (this.asteroidBuffer) {
      this.asteroidBuffer.texture.destroy(true);
      this.asteroidBuffer = null;
    }

    this.asteroidBuffer = PixelArt.createDynamicBuffer(side, side);

    if (!this.asteroidSettledSprite) {
      this.asteroidSettledSprite = new Sprite(this.asteroidBuffer.texture);
      this.asteroidSettledSprite.anchor.set(0.5, 0.5);
      // Place settled texture beneath moving incoming pixels inside asteroidContainer.
      this.asteroidContainer.addChildAt(this.asteroidSettledSprite, 0);
    } else {
      this.asteroidSettledSprite.texture = this.asteroidBuffer.texture;
    }
  }

  /**
   * Generates a crisp, deterministic pixel starfield matching the internal viewport size.
   */
  private rebuildStarfield(metrics: ViewportMetrics): void {
    const { internalWidth: width, internalHeight: height } = metrics;
    const rgba = new Uint8Array(width * height * 4);
    const palette = GameConfig.palette;

    // Subtle deep-navy vignette background over the space void.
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
        // Quantized 4-band pixel-art radial gradient (no smooth gradient banding).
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
