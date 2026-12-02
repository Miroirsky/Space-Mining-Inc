import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import {
  Asteroid,
  AsteroidState,
  type MovingPixel,
} from '../entities/Asteroid';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

export type RandomSource = () => number;

const PIXEL_CONTACT_DISTANCE_SQ = 1.05 * 1.05;
const RAY_STEP_SIZE = 0.45;

/**
 * Procedural pixel-by-pixel asteroid growth system (Phase 1: `GENERATING`).
 *
 * Supports arbitrarily many asteroids generating concurrently in `world.asteroids`:
 * each call to `startGeneration` adds a new independent asteroid with its own state,
 * position, and pixel stream.
 */
export class AsteroidGenerationSystem {
  private readonly config: AsteroidConfig;
  private readonly random: RandomSource;
  private nextPixelId = 1;

  constructor(
    config: AsteroidConfig = AsteroidValues,
    random: RandomSource = Math.random,
  ) {
    this.config = config;
    this.random = random;
  }

  /**
   * Spawns a new independent asteroid in the world without removing existing asteroids.
   * Uses `centerPosition` when provided, or automatically selects `(0, 0)` when clear
   * and a well-spaced viewport position when `(0, 0)` is already occupied.
   */
  public startGeneration(world: World, centerPosition?: Vector2): Asteroid {
    const generationId = world.asteroids.allocateId();
    const estimatedRadius = Math.ceil(Math.sqrt(this.config.pixelCount) * 0.65);
    const spawnPos =
      centerPosition ??
      world.asteroids.findSpawnPosition(
        world.camera,
        estimatedRadius,
        this.random,
      );

    const asteroid = new Asteroid(
      generationId,
      this.config.pixelCount,
      spawnPos,
      this.config,
    );

    // Stage 1 — Place initial seed pixel at the asteroid's local center (0, 0).
    asteroid.addSettledPixel(0, 0, this.pickColor());
    asteroid.emittedPixelCount = 1;

    if (asteroid.emittedPixelCount >= asteroid.targetPixelCount) {
      asteroid.transitionToCompressing();
    }

    world.asteroids.add(asteroid);
    return asteroid;
  }

  /**
   * Interrupts further pixel spawning on a specific asteroid (or all generating asteroids).
   */
  public stopGeneration(world: World, targetAsteroid?: Asteroid): void {
    const targets = targetAsteroid
      ? [targetAsteroid]
      : world.asteroids.getAll();

    for (let i = 0; i < targets.length; i++) {
      const asteroid = targets[i]!;
      if (asteroid.state !== AsteroidState.GENERATING) {
        continue;
      }
      asteroid.isSpawning = false;
      asteroid.spawnAccumulator = 0;
      asteroid.isGenerating = asteroid.movingPixels.length > 0;
      if (!asteroid.isGenerating) {
        asteroid.transitionToCompressing();
      }
    }
  }

  public update(world: World, dt: number): void {
    if (dt <= 0) {
      return;
    }

    const asteroids = world.asteroids.getAll();
    for (let a = 0; a < asteroids.length; a++) {
      const asteroid = asteroids[a]!;
      if (asteroid.active && asteroid.state === AsteroidState.GENERATING) {
        this.updateSingleAsteroid(asteroid, dt);
      }
    }
  }

  private updateSingleAsteroid(asteroid: Asteroid, dt: number): void {
    // 1. Advance all existing in-flight pixels toward the asteroid center.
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

    if (asteroid.emittedPixelCount >= asteroid.targetPixelCount) {
      asteroid.isSpawning = false;
      asteroid.spawnAccumulator = 0;
    }

    // 2. Continuously spawn new pixels at `pxPerSecond` up to `targetPixelCount`.
    if (asteroid.isSpawning && this.config.pxPerSecond > 0) {
      asteroid.spawnAccumulator += this.config.pxPerSecond * dt;
      const desiredSpawn = Math.floor(asteroid.spawnAccumulator + 1e-9);
      asteroid.spawnAccumulator = Math.max(
        0,
        asteroid.spawnAccumulator - desiredSpawn,
      );

      const remainingQuota = Math.max(
        0,
        asteroid.targetPixelCount - asteroid.emittedPixelCount,
      );
      const spawnCount = Math.min(desiredSpawn, remainingQuota);

      for (let i = 0; i < spawnCount; i++) {
        const pixel = this.createMovingPixel(asteroid);
        asteroid.emittedPixelCount += 1;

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

      if (asteroid.emittedPixelCount >= asteroid.targetPixelCount) {
        asteroid.isSpawning = false;
        asteroid.spawnAccumulator = 0;
      }
    }

    asteroid.isGenerating =
      asteroid.isSpawning || asteroid.movingPixels.length > 0;

    if (!asteroid.isGenerating) {
      asteroid.transitionToCompressing();
    }
  }

  private createMovingPixel(asteroid: Asteroid): MovingPixel {
    const spawnDistance = asteroid.getSpawnDistance();
    const angle = this.random() * Math.PI * 2;
    const startX = Math.cos(angle) * spawnDistance;
    const startY = Math.sin(angle) * spawnDistance;
    const duration = Math.max(0.001, this.config.pixelTravelTime);

    return {
      id: this.nextPixelId++,
      startX,
      startY,
      x: startX,
      y: startY,
      elapsed: 0,
      duration,
      color: this.pickColor(),
    };
  }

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
