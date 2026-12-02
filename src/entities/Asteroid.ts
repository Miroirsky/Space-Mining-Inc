import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { Vector2 } from '../utils/Vector2';
import { Entity } from './Entity';

/**
 * Explicit lifecycle phases of an asteroid:
 * 1. GENERATING     — Procedural radial pixel-by-pixel accretion.
 * 2. COMPRESSING    — Radial falling-sand cellular automaton compaction.
 * 3. PHYSICS_ACTIVE — Solidified zero-friction rigid body subject to collisions & destruction.
 */
export const AsteroidState = {
  GENERATING: 'GENERATING',
  COMPRESSING: 'COMPRESSING',
  PHYSICS_ACTIVE: 'PHYSICS_ACTIVE',
} as const;

export type AsteroidState = (typeof AsteroidState)[keyof typeof AsteroidState];

export interface SettledPixel {
  /** Integer X offset relative to asteroid center (0, 0). */
  x: number;
  /** Integer Y offset relative to asteroid center (0, 0). */
  y: number;
  /** 24-bit RGB color of this permanent pixel. */
  readonly color: number;
}

export interface MovingPixel {
  /** Unique identifier of this pixel within the asteroid generation. */
  readonly id: number;
  /** Spawn X offset relative to asteroid center. */
  readonly startX: number;
  /** Spawn Y offset relative to asteroid center. */
  readonly startY: number;
  /** Current animated X offset relative to asteroid center. */
  x: number;
  /** Current animated Y offset relative to asteroid center. */
  y: number;
  /** Elapsed travel time in seconds since spawn. */
  elapsed: number;
  /** Total travel duration in seconds from spawn position to center (0, 0). */
  readonly duration: number;
  /** 24-bit RGB color of this pixel. */
  readonly color: number;
}

const MIN_INITIAL_HALF_EXTENT = 24;

/**
 * Asteroid entity whose size is dynamically defined by its current number of pixels
 * (`size === pixelCount === settledPixels.length`).
 *
 * Uses a dynamically expandable spatial occupancy grid so no fixed pixel dimension
 * constrains growth, while keeping contact, compression, and destruction checks O(1).
 */
export class Asteroid extends Entity {
  public readonly generationId: number;
  public readonly targetPixelCount: number;

  public gridHalfExtent: number;
  public gridSide: number;

  public state: AsteroidState = AsteroidState.GENERATING;

  public readonly settledPixels: SettledPixel[] = [];
  public readonly movingPixels: MovingPixel[] = [];

  /** Distance from center (0, 0) to the farthest settled pixel. */
  public maxPixelDistance = 0;

  /** True while new pixels are still being spawned during `GENERATING`. */
  public isSpawning = true;

  /** True while in `GENERATING` phase. */
  public isGenerating = true;

  /** Incremented whenever existing settled pixels relocate or are destroyed. */
  public pixelLayoutRevision = 0;

  private occupancyGrid: Uint8Array;

  constructor(
    generationId: number,
    targetPixelCount: number = AsteroidValues.pixelCount,
    position: Vector2 = Vector2.zero(),
    config: AsteroidConfig = AsteroidValues,
  ) {
    super({
      id: `asteroid-${generationId}`,
      position,
      velocity: Vector2.zero(),
      mass: config.minMass,
      radius: 1,
      maxSpeed: config.maxSpeed,
      // Zero space friction: asteroids never decelerate on their own.
      linearDamping: 0,
    });

    this.generationId = generationId;
    this.targetPixelCount = Math.max(1, Math.round(targetPixelCount));

    // Estimate initial grid capacity from pixel count; expands automatically if branches grow wider.
    const estimatedRadius = Math.ceil(Math.sqrt(this.targetPixelCount) * 1.4);
    this.gridHalfExtent = Math.max(MIN_INITIAL_HALF_EXTENT, estimatedRadius + 8);
    this.gridSide = this.gridHalfExtent * 2 + 1;
    this.occupancyGrid = new Uint8Array(this.gridSide * this.gridSide);
  }

  /**
   * Current size of the asteroid in pixel units (1 pixel = 1 unit of size).
   */
  public get size(): number {
    return this.settledPixels.length;
  }

  /**
   * Current number of remaining permanent pixels in the asteroid.
   */
  public get pixelCount(): number {
    return this.settledPixels.length;
  }

  /**
   * Transitions the asteroid from `GENERATING` into `COMPRESSING`.
   */
  public transitionToCompressing(): void {
    if (this.state !== AsteroidState.GENERATING) {
      return;
    }
    this.isSpawning = false;
    this.isGenerating = false;
    this.movingPixels.length = 0;
    this.state = AsteroidState.COMPRESSING;
  }

  /**
   * Finalizes compression, computes physical mass & bounding radius from settled pixels,
   * and transitions into `PHYSICS_ACTIVE`.
   */
  public activatePhysics(config: AsteroidConfig = AsteroidValues): void {
    this.recomputeMaxPixelDistance();
    this.syncPhysicalProperties(config);
    this.linearDamping = 0;
    this.clearForces();
    this.state = AsteroidState.PHYSICS_ACTIVE;
  }

  /**
   * Updates bounding radius and mass from the currently remaining pixels.
   */
  public syncPhysicalProperties(config: AsteroidConfig = AsteroidValues): void {
    if (this.settledPixels.length === 0) {
      this.maxPixelDistance = 0;
      this.radius = 0;
      this.mass = config.minMass;
      this.active = false;
      return;
    }

    this.radius = Math.max(1, this.maxPixelDistance + 0.5);
    this.mass = Math.max(
      config.minMass,
      this.settledPixels.length * config.massPerPixel,
    );
    this.maxSpeed = config.maxSpeed;
  }

  /**
   * Effective outer radius of the asteroid (minimum 1px when only the central seed pixel exists)
   * so new pixels spawn at `2 * effectiveMaxRadius`.
   */
  public getEffectiveMaxRadius(): number {
    return Math.max(1, this.maxPixelDistance);
  }

  /**
   * Spawn distance for newly generated pixels: exact 2x of the current maximum radius.
   */
  public getSpawnDistance(): number {
    return this.getEffectiveMaxRadius() * 2;
  }

  public isWithinGrid(gx: number, gy: number): boolean {
    return (
      gx >= -this.gridHalfExtent &&
      gx <= this.gridHalfExtent &&
      gy >= -this.gridHalfExtent &&
      gy <= this.gridHalfExtent
    );
  }

  public toGridIndex(gx: number, gy: number): number {
    return (
      (gy + this.gridHalfExtent) * this.gridSide + (gx + this.gridHalfExtent)
    );
  }

  public isOccupied(gx: number, gy: number): boolean {
    if (!this.isWithinGrid(gx, gy)) {
      return false;
    }
    return this.occupancyGrid[this.toGridIndex(gx, gy)] === 1;
  }

  public getOccupancyBuffer(): Uint8Array {
    return this.occupancyGrid;
  }

  /**
   * O(1) contact check inspecting the 3x3 neighborhood around (fx, fy) to detect
   * when an incoming pixel touches any already-settled permanent pixel.
   */
  public hasContactNear(
    fx: number,
    fy: number,
    contactDistanceSq: number,
  ): boolean {
    const centerGX = Math.round(fx);
    const centerGY = Math.round(fy);

    for (let ny = centerGY - 1; ny <= centerGY + 1; ny++) {
      if (ny < -this.gridHalfExtent || ny > this.gridHalfExtent) {
        continue;
      }
      const rowOffset = (ny + this.gridHalfExtent) * this.gridSide;
      for (let nx = centerGX - 1; nx <= centerGX + 1; nx++) {
        if (nx < -this.gridHalfExtent || nx > this.gridHalfExtent) {
          continue;
        }
        if (this.occupancyGrid[rowOffset + nx + this.gridHalfExtent] === 1) {
          const dx = fx - nx;
          const dy = fy - ny;
          if (dx * dx + dy * dy <= contactDistanceSq) {
            return true;
          }
        }
      }
    }

    return false;
  }

  /**
   * Permanently attaches a pixel at integer offset (gx, gy), dynamically expanding
   * the spatial occupancy grid whenever the asteroid grows beyond current bounds.
   */
  public addSettledPixel(gx: number, gy: number, color: number): boolean {
    const requiredExtent = Math.max(Math.abs(gx), Math.abs(gy));
    if (requiredExtent >= this.gridHalfExtent - 2) {
      this.expandGrid(Math.max(this.gridHalfExtent * 2, requiredExtent + 16));
    }

    if (this.isOccupied(gx, gy)) {
      return false;
    }

    this.occupancyGrid[this.toGridIndex(gx, gy)] = 1;
    this.settledPixels.push({ x: gx, y: gy, color });

    const dist = Math.hypot(gx, gy);
    if (dist > this.maxPixelDistance) {
      this.maxPixelDistance = dist;
    }

    return true;
  }

  /**
   * Destroys and removes all permanent pixels inside the circular impact zone centered at
   * `(localX, localY)` in asteroid-local coordinates. Only active in `PHYSICS_ACTIVE`.
   *
   * @returns Exact number of unique pixels removed during this call.
   */
  public removePixelsInRadius(
    localX: number,
    localY: number,
    craterRadius: number,
    config: AsteroidConfig = AsteroidValues,
  ): number {
    if (
      this.state !== AsteroidState.PHYSICS_ACTIVE ||
      craterRadius <= 0 ||
      this.settledPixels.length === 0
    ) {
      return 0;
    }

    const radiusSq = craterRadius * craterRadius;
    let writeIndex = 0;
    let removedCount = 0;
    let maxRemainingDistSq = 0;

    for (let i = 0; i < this.settledPixels.length; i++) {
      const px = this.settledPixels[i]!;
      const dx = px.x - localX;
      const dy = px.y - localY;

      if (dx * dx + dy * dy <= radiusSq) {
        this.occupancyGrid[this.toGridIndex(px.x, px.y)] = 0;
        removedCount += 1;
      } else {
        this.settledPixels[writeIndex] = px;
        writeIndex += 1;
        const distSq = px.x * px.x + px.y * px.y;
        if (distSq > maxRemainingDistSq) {
          maxRemainingDistSq = distSq;
        }
      }
    }

    if (removedCount > 0) {
      this.settledPixels.length = writeIndex;
      this.maxPixelDistance = Math.sqrt(maxRemainingDistSq);
      this.pixelLayoutRevision += 1;
      this.syncPhysicalProperties(config);
    }

    return removedCount;
  }

  /**
   * Recomputes exact outer pixel distance from all remaining pixels.
   */
  public recomputeMaxPixelDistance(): void {
    let maxDistSq = 0;
    for (let i = 0; i < this.settledPixels.length; i++) {
      const px = this.settledPixels[i]!;
      const distSq = px.x * px.x + px.y * px.y;
      if (distSq > maxDistSq) {
        maxDistSq = distSq;
      }
    }
    this.maxPixelDistance = Math.sqrt(maxDistSq);
  }

  private expandGrid(nextHalfExtent: number): void {
    const safeHalf = Math.max(this.gridHalfExtent + 8, Math.ceil(nextHalfExtent));
    const nextSide = safeHalf * 2 + 1;
    const nextGrid = new Uint8Array(nextSide * nextSide);

    for (let i = 0; i < this.settledPixels.length; i++) {
      const px = this.settledPixels[i]!;
      const idx = (px.y + safeHalf) * nextSide + (px.x + safeHalf);
      nextGrid[idx] = 1;
    }

    this.gridHalfExtent = safeHalf;
    this.gridSide = nextSide;
    this.occupancyGrid = nextGrid;
    this.pixelLayoutRevision += 1;
  }
}
