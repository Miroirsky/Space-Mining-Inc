import { Vector2 } from '../utils/Vector2';

export interface SettledPixel {
  /** Integer X offset relative to asteroid center (0, 0). */
  readonly x: number;
  /** Integer Y offset relative to asteroid center (0, 0). */
  readonly y: number;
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

/**
 * Pure data representation of a procedurally accreting pixel-by-pixel asteroid.
 * Kept free of PixiJS and physics forces: stores settled pixels in an O(1) spatial
 * grid alongside active in-flight pixels moving toward the core.
 */
export class Asteroid {
  public readonly generationId: number;
  public readonly position: Vector2;
  public readonly referenceSize: number;
  public readonly targetRadius: number;
  public readonly gridHalfExtent: number;
  public readonly gridSide: number;

  public readonly settledPixels: SettledPixel[] = [];
  public readonly movingPixels: MovingPixel[] = [];

  /** Distance from center (0, 0) to the farthest settled pixel. */
  public maxPixelDistance = 0;

  /** True while new pixels are still being spawned around the asteroid. */
  public isSpawning = true;

  /** True while either new pixels are spawning or existing pixels are still in flight. */
  public isGenerating = true;

  private readonly occupancyGrid: Uint8Array;

  constructor(
    generationId: number,
    referenceSize: number,
    position: Vector2 = Vector2.zero(),
  ) {
    this.generationId = generationId;
    this.position = position;
    this.referenceSize = Math.max(2, Math.round(referenceSize));
    this.targetRadius = this.referenceSize * 0.5;
    // Extra safety margin around targetRadius so boundary contacts always fit inside the grid.
    this.gridHalfExtent = Math.ceil(this.targetRadius) + 6;
    this.gridSide = this.gridHalfExtent * 2 + 1;
    this.occupancyGrid = new Uint8Array(this.gridSide * this.gridSide);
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

  public isOccupied(gx: number, gy: number): boolean {
    if (!this.isWithinGrid(gx, gy)) {
      return false;
    }
    const index =
      (gy + this.gridHalfExtent) * this.gridSide + (gx + this.gridHalfExtent);
    return this.occupancyGrid[index] === 1;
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
   * Permanently attaches a pixel at integer offset (gx, gy) and updates maxPixelDistance in O(1).
   */
  public addSettledPixel(gx: number, gy: number, color: number): boolean {
    if (!this.isWithinGrid(gx, gy) || this.isOccupied(gx, gy)) {
      return false;
    }

    const index =
      (gy + this.gridHalfExtent) * this.gridSide + (gx + this.gridHalfExtent);
    this.occupancyGrid[index] = 1;
    this.settledPixels.push({ x: gx, y: gy, color });

    const dist = Math.hypot(gx, gy);
    if (dist > this.maxPixelDistance) {
      this.maxPixelDistance = dist;
    }

    return true;
  }
}
