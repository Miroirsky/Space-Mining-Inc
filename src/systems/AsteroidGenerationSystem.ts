import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import {
  Asteroid,
  AsteroidState,
  type MovingPixel,
} from '../entities/Asteroid';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

export type RandomSource = () => number;

/**
 * Center-to-center touch distance squared (~1.05 px) so two 1x1 pixels lock
 * immediately on edge/corner contact without tunneling or overlapping.
 */
const PIXEL_CONTACT_DISTANCE_SQ = 1.05 * 1.05;

/** Maximum ray-march step length (in pixels) to prevent tunneling at high speeds or low FPS. */
const RAY_STEP_SIZE = 0.45;

/**
 * Procedural pixel-by-pixel asteroid growth system (Phase 1: `GENERATING`).
 *
 * Asteroid size is determined directly by the number of pixels generated (`pixelCount`),
 * with 1 pixel = 1 unit of size. Once the target pixel count has been emitted and all
 * in-flight pixels settle, automatically transitions into `AsteroidState.COMPRESSING`.
 */
export class AsteroidGenerationSystem {
  private readonly config: AsteroidConfig;
  private readonly random: RandomSource;

  private generationCounter = 0;
  private nextPixelId = 1;
  private spawnAccumulator = 0;
  private totalGeneratedPixels = 0;

  constructor(
    config: AsteroidConfig = AsteroidValues,
    random: RandomSource = Math.random,
  ) {
    this.config = config;
    this.random = random;
  }

  /**
   * Starts (or restarts) an asteroid generation at the given world position.
   * Any previous asteroid and in-flight pixels are cleanly replaced.
   */
  public startGeneration(
    world: World,
    centerPosition: Vector2 = Vector2.zero(),
  ): Asteroid {
    this.generationCounter += 1;
    this.nextPixelId = 1;
    this.spawnAccumulator = 0;
    this.totalGeneratedPixels = 0;

    const asteroid = new Asteroid(
      this.generationCounter,
      this.config.pixelCount,
      centerPosition,
      this.config,
    );

    // Stage 1 — Place initial seed pixel at the exact center (0, 0).
    asteroid.addSettledPixel(0, 0, this.pickColor());
    this.totalGeneratedPixels = 1;

    if (this.totalGeneratedPixels >= asteroid.targetPixelCount) {
      asteroid.transitionToCompressing();
    }

    world.setAsteroid(asteroid);
    return asteroid;
  }

  /**
   * Interrupts further pixel spawning while letting any remaining in-flight pixels finish.
   */
  public stopGeneration(world: World): void {
    const asteroid = world.asteroid;
    if (!asteroid || asteroid.state !== AsteroidState.GENERATING) {
      return;
    }
    asteroid.isSpawning = false;
    this.spawnAccumulator = 0;
    asteroid.isGenerating = asteroid.movingPixels.length > 0;
    if (!asteroid.isGenerating) {
      asteroid.transitionToCompressing();
    }
  }

  public update(world: World, dt: number): void {
    const asteroid = world.asteroid;
    if (
      !asteroid ||
      asteroid.state !== AsteroidState.GENERATING ||
      dt <= 0
    ) {
      return;
    }

    // 1. Advance all existing in-flight pixels toward the center.
    let writeIndex = 0;
    const moving = asteroid.movingPixels;
    for (let i = 0; i < moving.length; i++) {
      const pixel = moving[i]!;
      const hasSettled = this.advanceMovingPixel(asteroid, pixel, dt);
      if (!hasSettled) {
        moving[writeIndex] = pixel;
        writeIndex += 1;
      }
    }
    moving.length = writeIndex;

    // Check whether the configured pixel count has been emitted.
    if (this.totalGeneratedPixels >= asteroid.targetPixelCount) {
      asteroid.isSpawning = false;
      this.spawnAccumulator = 0;
    }

    // 2. Continuously spawn new pixels at `pxPerSecond` up to `targetPixelCount`.
    if (asteroid.isSpawning && this.config.pxPerSecond > 0) {
      this.spawnAccumulator += this.config.pxPerSecond * dt;
      const desiredSpawn = Math.floor(this.spawnAccumulator + 1e-9);
      this.spawnAccumulator = Math.max(0, this.spawnAccumulator - desiredSpawn);

      const remainingQuota = Math.max(
        0,
        asteroid.targetPixelCount - this.totalGeneratedPixels,
      );
      const spawnCount = Math.min(desiredSpawn, remainingQuota);

      for (let i = 0; i < spawnCount; i++) {
        const pixel = this.createMovingPixel(asteroid);
        this.totalGeneratedPixels += 1;

        // Stagger sub-frame birth time so high spawn rates form a smooth stream.
        const birthTimeInFrame = Math.min(
          dt,
          (i + 1) / this.config.pxPerSecond,
        );
        const initialMoveDt = Math.max(0, dt - birthTimeInFrame);

        if (initialMoveDt > 0) {
          const settledImmediately = this.advanceMovingPixel(
            asteroid,
            pixel,
            initialMoveDt,
          );
          if (!settledImmediately) {
            asteroid.movingPixels.push(pixel);
          }
        } else {
          asteroid.movingPixels.push(pixel);
        }
      }

      if (this.totalGeneratedPixels >= asteroid.targetPixelCount) {
        asteroid.isSpawning = false;
        this.spawnAccumulator = 0;
      }
    }

    asteroid.isGenerating =
      asteroid.isSpawning || asteroid.movingPixels.length > 0;

    // Automatically hand off to Falling Sand compression once all generated pixels have arrived.
    if (!asteroid.isGenerating) {
      asteroid.transitionToCompressing();
    }
  }

  /**
   * Stage 2 — Creates one pixel at a random angle and distance `2 * maxRadius` from center.
   */
  private createMovingPixel(asteroid: Asteroid): MovingPixel {
    const spawnDistance = asteroid.getSpawnDistance();
    const angle = this.random() * Math.PI * 2;
    const startX = Math.cos(angle) * spawnDistance;
    const startY = Math.sin(angle) * spawnDistance;
    const duration = Math.max(0.001, this.config.pixelTravelTime);

    const pixel: MovingPixel = {
      id: this.nextPixelId++,
      startX,
      startY,
      x: startX,
      y: startY,
      elapsed: 0,
      duration,
      color: this.pickColor(),
    };

    return pixel;
  }

  /**
   * Stage 3 — Advances a moving pixel along its radial trajectory toward (0, 0),
   * locking it permanently the instant it touches an existing pixel.
   */
  private advanceMovingPixel(
    asteroid: Asteroid,
    pixel: MovingPixel,
    stepDt: number,
  ): boolean {
    const prevX = pixel.x;
    const prevY = pixel.y;

    pixel.elapsed = Math.min(pixel.duration, pixel.elapsed + stepDt);
    const progress = pixel.elapsed / pixel.duration;

    const nextX = pixel.startX * (1 - progress);
    const nextY = pixel.startY * (1 - progress);

    const segDx = nextX - prevX;
    const segDy = nextY - prevY;
    const segLength = Math.hypot(segDx, segDy);
    const subSteps = Math.max(1, Math.ceil(segLength / RAY_STEP_SIZE));

    let lastFreeGX = Math.round(prevX);
    let lastFreeGY = Math.round(prevY);

    for (let s = 1; s <= subSteps; s++) {
      const t = s / subSteps;
      const sampleX = prevX + segDx * t;
      const sampleY = prevY + segDy * t;
      const gx = Math.round(sampleX);
      const gy = Math.round(sampleY);

      if (asteroid.isOccupied(gx, gy)) {
        this.settleAtNearestFreeCell(asteroid, lastFreeGX, lastFreeGY, pixel);
        return true;
      }

      if (asteroid.hasContactNear(sampleX, sampleY, PIXEL_CONTACT_DISTANCE_SQ)) {
        this.settleAtNearestFreeCell(asteroid, gx, gy, pixel);
        return true;
      }

      lastFreeGX = gx;
      lastFreeGY = gy;
    }

    if (pixel.elapsed >= pixel.duration) {
      this.settleAtNearestFreeCell(asteroid, lastFreeGX, lastFreeGY, pixel);
      return true;
    }

    pixel.x = nextX;
    pixel.y = nextY;
    return false;
  }

  private settleAtNearestFreeCell(
    asteroid: Asteroid,
    gx: number,
    gy: number,
    pixel: MovingPixel,
  ): void {
    if (asteroid.addSettledPixel(gx, gy, pixel.color)) {
      return;
    }

    const startLen = Math.hypot(pixel.startX, pixel.startY);
    const dirX = startLen > 1e-6 ? pixel.startX / startLen : 1;
    const dirY = startLen > 1e-6 ? pixel.startY / startLen : 0;

    for (let step = 1; step <= asteroid.gridHalfExtent + 32; step++) {
      const candidateX = Math.round(gx + dirX * step);
      const candidateY = Math.round(gy + dirY * step);
      if (asteroid.addSettledPixel(candidateX, candidateY, pixel.color)) {
        return;
      }
    }
  }

  private pickColor(): number {
    const palette = this.config.colors;
    if (palette.length === 0) {
      return 0x475569;
    }
    const index = Math.min(
      palette.length - 1,
      Math.floor(this.random() * palette.length),
    );
    return palette[index] ?? 0x475569;
  }
}
