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
 * and active Damage upgrade multiplier, removing destroyed pixels from `PHYSICS_ACTIVE` asteroids.
 */
export class AsteroidDestructionSystem {
  private readonly asteroidConfig: AsteroidConfig;
  private readonly shipConfig: ShipConfig;
  private damageMultiplier = 1;

  constructor(
    asteroidConfig: AsteroidConfig = AsteroidValues,
    shipConfig: ShipConfig = ShipValues,
  ) {
    this.asteroidConfig = asteroidConfig;
    this.shipConfig = shipConfig;
  }

  public setDamageMultiplier(multiplier: number): void {
    this.damageMultiplier = Math.max(0, multiplier);
  }

  public getDamageMultiplier(): number {
    return this.damageMultiplier;
  }

  public applyImpacts(
    world: World,
    impacts: readonly CollisionImpact[],
  ): number {
    let totalDestroyed = 0;
    for (let i = 0; i < impacts.length; i++) {
      const res = this.applyImpact(world, impacts[i]!);
      totalDestroyed += res.destroyedPixels;
    }
    return totalDestroyed;
  }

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

    if (asteroid.size === 0) {
      world.asteroids.remove(asteroid);
    }

    return { destroyedPixels, craterRadius };
  }

  /**
   * Computes circular crater radius from relative normal impact speed and `damageMultiplier`.
   * Scales radius by `sqrt(damageMultiplier)` so destroyed 2D pixel area (damage!) scales
   * multiplicatively by `damageMultiplier` (`x1`, `x1.5`, `x2.25`, `x3.375`, ...) at all speeds.
   */
  public computeCraterRadius(relativeImpactSpeed: number): number {
    if (relativeImpactSpeed < this.asteroidConfig.minImpactSpeed) {
      return 0;
    }

    const totalPower =
      Math.max(0, this.shipConfig.destructionPower) * this.damageMultiplier;
    if (totalPower <= 0) {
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

    const baseRadius = minRadius + (maxRadius - minRadius) * normalizedSpeed;
    return baseRadius * Math.sqrt(totalPower);
  }
}
