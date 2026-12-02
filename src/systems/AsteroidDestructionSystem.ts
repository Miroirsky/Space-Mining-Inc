import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { ShipValues, type ShipConfig } from '../Value/Ship';
import { AsteroidState } from '../entities/Asteroid';
import { World } from '../world/World';
import type { CollisionImpact } from './CollisionSystem';

export interface DestructionResult {
  /** Exact number of asteroid pixels destroyed during this impact. */
  readonly destroyedPixels: number;
  /** Computed crater radius in pixels for this impact. */
  readonly craterRadius: number;
}

/**
 * Computes impact crater radii from ship-asteroid relative collision speeds
 * and removes destroyed pixels from `PHYSICS_ACTIVE` asteroids.
 *
 * Kept strictly separated from collision impulse physics and resource inventory.
 */
export class AsteroidDestructionSystem {
  private readonly asteroidConfig: AsteroidConfig;
  private readonly shipConfig: ShipConfig;

  constructor(
    asteroidConfig: AsteroidConfig = AsteroidValues,
    shipConfig: ShipConfig = ShipValues,
  ) {
    this.asteroidConfig = asteroidConfig;
    this.shipConfig = shipConfig;
  }

  /**
   * Processes a collision impact on the active world asteroid.
   * Does nothing unless the asteroid is in `AsteroidState.PHYSICS_ACTIVE`.
   */
  public applyImpact(
    world: World,
    impact: CollisionImpact | null,
  ): DestructionResult {
    if (!impact) {
      return { destroyedPixels: 0, craterRadius: 0 };
    }

    const asteroid = impact.asteroid;
    if (
      !asteroid.active ||
      asteroid.state !== AsteroidState.PHYSICS_ACTIVE ||
      asteroid.size === 0
    ) {
      return { destroyedPixels: 0, craterRadius: 0 };
    }

    const craterRadius = this.computeCraterRadius(impact.relativeImpactSpeed);
    if (craterRadius <= 0) {
      return { destroyedPixels: 0, craterRadius: 0 };
    }

    const destroyedPixels = asteroid.removePixelsInRadius(
      impact.localImpactPoint.x,
      impact.localImpactPoint.y,
      craterRadius,
      this.asteroidConfig,
    );

    // If the entire asteroid has been mined away, remove it cleanly from the world.
    if (asteroid.size === 0 && world.asteroid === asteroid) {
      world.setAsteroid(null);
    }

    return { destroyedPixels, craterRadius };
  }

  /**
   * Computes the circular crater radius (in pixels) from the relative normal approach speed
   * between ship and asteroid.
   */
  public computeCraterRadius(relativeImpactSpeed: number): number {
    if (relativeImpactSpeed < this.asteroidConfig.minImpactSpeed) {
      return 0;
    }

    const power = Math.max(0, this.shipConfig.destructionPower);
    if (power <= 0) {
      return 0;
    }

    const minSpeed = this.asteroidConfig.minImpactSpeed;
    const maxSpeed = Math.max(
      minSpeed + 1,
      this.asteroidConfig.referenceMaxImpactSpeed,
    );
    const normalizedSpeed = Math.max(
      0,
      Math.min(1, (relativeImpactSpeed - minSpeed) / (maxSpeed - minSpeed)),
    );

    const minRadius = Math.max(0, this.asteroidConfig.minDestructionRadius);
    const maxRadius = Math.max(
      minRadius,
      this.asteroidConfig.maxDestructionRadius,
    );

    const scaledFactor = Math.min(1, normalizedSpeed * power);
    return minRadius + (maxRadius - minRadius) * scaledFactor;
  }
}
