import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { Asteroid, type MovingPixel } from '../entities/Asteroid';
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
 * Procedural pixel-by-pixel asteroid growth system.
 *
 * Implements the 4-stage accretion algorithm completely decoupled from PixiJS:
 * 1. Places a central seed pixel at (0, 0).
 * 2. Spawns pixels at random angles on a circle of radius `2 * maxRadius`.
 * 3. Moves each pixel linearly toward (0, 0) in exact `pixelTravelTime` seconds,
 *    stopping and locking permanently upon touching any existing settled pixel.
 * 4. Emits `pxPerSecond` new pixels continuously using `deltaTime` until interrupted
 *    or until the asteroid reaches its configured reference `size`.
 */
export class AsteroidGenerationSystem {
  private readonly config: AsteroidConfig;
  private readonly random: RandomSource;

  private generationCounter = 0;
  private nextPixelId = 1;
  private spawnAccumulator = 0;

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

    const asteroid = new Asteroid(
      this.generationCounter,
      this.config.size,
      centerPosition,
    );

    // Stage 1 — Place initial seed pixel at the exact center (0, 0).
    asteroid.addSettledPixel(0, 0, this.pickColor());

    if (asteroid.maxPixelDistance >= asteroid.targetRadius) {
      asteroid.isSpawning = false;
      asteroid.isGenerating = false;
    }

    world.setAsteroid(asteroid);
    return asteroid;
  }

  /**
   * Interrupts further pixel spawning while letting or clearing active generation cleanly.
   */
  public stopGeneration(world: World): void {
    const asteroid = world.asteroid;
    if (!asteroid) {
      return;
    }
    asteroid.isSpawning = false;
    this.spawnAccumulator = 0;
    asteroid.isGenerating = asteroid.movingPixels.length > 0;
  }

  public update(world: World, dt: number): void {
    const asteroid = world.asteroid;
    if (!asteroid || !asteroid.isGenerating || dt <= 0) {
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

    // Check whether reference size limit has been reached.
    if (asteroid.maxPixelDistance >= asteroid.targetRadius) {
      asteroid.isSpawning = false;
      this.spawnAccumulator = 0;
    }

    // 2. Continuously spawn new pixels at `pxPerSecond` with sub-frame time accuracy.
    if (asteroid.isSpawning && this.config.pxPerSecond > 0) {
      this.spawnAccumulator += this.config.pxPerSecond * dt;
      const spawnCount = Math.floor(this.spawnAccumulator + 1e-9);
      this.spawnAccumulator = Math.max(0, this.spawnAccumulator - spawnCount);

      for (let i = 0; i < spawnCount; i++) {
        if (asteroid.maxPixelDistance >= asteroid.targetRadius) {
          asteroid.isSpawning = false;
          this.spawnAccumulator = 0;
          break;
        }

        const pixel = this.createMovingPixel(asteroid);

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
    }

    asteroid.isGenerating =
      asteroid.isSpawning || asteroid.movingPixels.length > 0;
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
   *
   * @returns `true` if the pixel made contact and became permanent, `false` if still in flight.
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

  /**
   * Commits a pixel permanently to `(gx, gy)`, or steps outward along its incoming ray
   * if another simultaneous pixel claimed `(gx, gy)` in the same frame.
   */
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

    for (let step = 1; step <= asteroid.gridHalfExtent; step++) {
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
