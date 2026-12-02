import { Asteroid } from '../entities/Asteroid';
import { Vector2 } from '../utils/Vector2';
import { Camera } from './Camera';

/**
 * Registry and lifecycle manager for all simultaneously active asteroids in the world.
 * Allocates unique asteroid IDs, finds non-overlapping spawn positions when generating
 * multiple asteroids, and purges depleted asteroids cleanly without per-frame allocations.
 */
export class AsteroidManager {
  private readonly list: Asteroid[] = [];
  private nextGenerationId = 1;

  public allocateId(): number {
    const id = this.nextGenerationId;
    this.nextGenerationId += 1;
    return id;
  }

  public get count(): number {
    return this.list.length;
  }

  public getAll(): readonly Asteroid[] {
    return this.list;
  }

  public getPrimary(): Asteroid | null {
    return this.list[0] ?? null;
  }

  public getById(generationId: number): Asteroid | undefined {
    for (let i = 0; i < this.list.length; i++) {
      const ast = this.list[i]!;
      if (ast.generationId === generationId) {
        return ast;
      }
    }
    return undefined;
  }

  public add(asteroid: Asteroid): void {
    if (asteroid.generationId >= this.nextGenerationId) {
      this.nextGenerationId = asteroid.generationId + 1;
    }
    this.list.push(asteroid);
  }

  public remove(asteroid: Asteroid): boolean {
    const index = this.list.indexOf(asteroid);
    if (index === -1) {
      return false;
    }
    this.list.splice(index, 1);
    return true;
  }

  public clear(): void {
    this.list.length = 0;
  }

  /**
   * Removes any inactive or 0-pixel asteroids in place.
   */
  public pruneDepleted(): void {
    let writeIndex = 0;
    for (let i = 0; i < this.list.length; i++) {
      const ast = this.list[i]!;
      if (ast.active && ast.size > 0) {
        this.list[writeIndex] = ast;
        writeIndex += 1;
      }
    }
    this.list.length = writeIndex;
  }

  /**
   * Picks a spawn position for a new asteroid:
   * - Uses exact center `(0, 0)` when unoccupied.
   * - Otherwise picks a well-spaced position inside the visible viewport so multiple
   *   asteroids can generate and coexist simultaneously without stacking on `(0, 0)`.
   */
  public findSpawnPosition(
    camera: Camera,
    estimatedRadius: number,
    random: () => number = Math.random,
  ): Vector2 {
    const origin = camera.position;
    if (this.isSpotClear(origin, estimatedRadius)) {
      return origin;
    }

    const halfW = (camera.getViewportWidth() * 0.5) / camera.zoom;
    const halfH = (camera.getViewportHeight() * 0.5) / camera.zoom;
    const padX = Math.min(halfW * 0.65, Math.max(36, estimatedRadius + 24));
    const padY = Math.min(halfH * 0.65, Math.max(36, estimatedRadius + 24));
    const spanX = Math.max(20, halfW - padX);
    const spanY = Math.max(20, halfH - padY);

    let bestCandidate = origin;
    let bestClearance = -Infinity;

    for (let attempt = 0; attempt < 24; attempt++) {
      const candidate = new Vector2(
        origin.x + (random() * 2 - 1) * spanX,
        origin.y + (random() * 2 - 1) * spanY,
      );
      const minDist = this.minClearanceToExisting(candidate, estimatedRadius);
      if (minDist >= 16) {
        return candidate;
      }
      if (minDist > bestClearance) {
        bestClearance = minDist;
        bestCandidate = candidate;
      }
    }

    return bestCandidate;
  }

  private isSpotClear(pos: Vector2, newRadius: number): boolean {
    return this.minClearanceToExisting(pos, newRadius) >= 12;
  }

  private minClearanceToExisting(pos: Vector2, newRadius: number): number {
    let minClearance = Infinity;
    for (let i = 0; i < this.list.length; i++) {
      const existing = this.list[i]!;
      const existingRadius = Math.max(
        existing.radius,
        Math.sqrt(existing.targetPixelCount) * 0.6,
      );
      const clearance =
        pos.distanceTo(existing.position) - (existingRadius + newRadius);
      if (clearance < minClearance) {
        minClearance = clearance;
      }
    }
    return minClearance;
  }
}
