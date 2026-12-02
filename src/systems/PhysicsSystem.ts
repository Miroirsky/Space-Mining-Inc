import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { GameConfig, type PhysicsConfig } from '../core/GameConfig';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { Entity } from '../entities/Entity';
import { Ship } from '../entities/Ship';
import { Vector2 } from '../utils/Vector2';
import { Camera } from '../world/Camera';
import { World } from '../world/World';

/**
 * Integrates forces, accelerations, damping, and velocities for active world bodies.
 *
 * - Damped entities (like the player ship) experience configured exponential drag.
 * - Solidified asteroids (`PHYSICS_ACTIVE`, `linearDamping === 0`) travel independently
 *   through space with zero friction and zero artificial deceleration, only experiencing
 *   external forces (collisions and progressive screen-boundary restoring force).
 */
export class PhysicsSystem {
  private readonly config: PhysicsConfig;
  private readonly asteroidConfig: AsteroidConfig;

  constructor(
    config: PhysicsConfig = GameConfig.physics,
    asteroidConfig: AsteroidConfig = AsteroidValues,
  ) {
    this.config = config;
    this.asteroidConfig = asteroidConfig;
  }

  public update(world: World, dt: number): void {
    if (dt <= 0) {
      return;
    }

    for (const entity of world.getEntities()) {
      if (!entity.active) {
        continue;
      }
      this.integrateEntity(entity, dt);
    }

    const asteroids = world.asteroids.getAll();
    for (let i = 0; i < asteroids.length; i++) {
      const asteroid = asteroids[i]!;
      if (!asteroid.active) {
        continue;
      }
      if (asteroid.mergeImmunityTimer > 0) {
        asteroid.mergeImmunityTimer = Math.max(
          0,
          asteroid.mergeImmunityTimer - dt,
        );
      }
      if (asteroid.state === AsteroidState.PHYSICS_ACTIVE) {
        this.applyScreenBoundaryForce(asteroid, world.camera);
        this.integrateEntity(asteroid, dt);
      }
    }
  }

  /**
   * Applies a smooth, progressive inward restoring force ONLY when an asteroid
   * approaches the viewport boundaries, keeping interior space completely friction-free.
   */
  public applyScreenBoundaryForce(asteroid: Asteroid, camera: Camera): void {
    const halfWidth = (camera.getViewportWidth() * 0.5) / camera.zoom;
    const halfHeight = (camera.getViewportHeight() * 0.5) / camera.zoom;

    const minX = camera.position.x - halfWidth;
    const maxX = camera.position.x + halfWidth;
    const minY = camera.position.y - halfHeight;
    const maxY = camera.position.y + halfHeight;

    const margin = Math.max(
      4,
      Math.min(
        this.asteroidConfig.boundaryMargin,
        halfWidth * 0.45,
        halfHeight * 0.45,
      ),
    );
    const stiffness = Math.max(0, this.asteroidConfig.boundaryStiffness);
    if (stiffness <= 0) {
      return;
    }

    let forceX = 0;
    let forceY = 0;

    const leftThreshold = minX + margin;
    const rightThreshold = maxX - margin;
    const topThreshold = minY + margin;
    const bottomThreshold = maxY - margin;

    if (asteroid.position.x < leftThreshold) {
      const depth = leftThreshold - asteroid.position.x;
      const ratio = depth / margin;
      forceX = asteroid.mass * stiffness * depth * (1 + ratio);
    } else if (asteroid.position.x > rightThreshold) {
      const depth = asteroid.position.x - rightThreshold;
      const ratio = depth / margin;
      forceX = -asteroid.mass * stiffness * depth * (1 + ratio);
    }

    if (asteroid.position.y < topThreshold) {
      const depth = topThreshold - asteroid.position.y;
      const ratio = depth / margin;
      forceY = asteroid.mass * stiffness * depth * (1 + ratio);
    } else if (asteroid.position.y > bottomThreshold) {
      const depth = asteroid.position.y - bottomThreshold;
      const ratio = depth / margin;
      forceY = -asteroid.mass * stiffness * depth * (1 + ratio);
    }

    if (forceX !== 0 || forceY !== 0) {
      asteroid.applyForce(new Vector2(forceX, forceY));
    }
  }

  public integrateEntity(entity: Entity, dt: number): void {
    if (!entity.active || dt <= 0) {
      return;
    }

    const previousVelocity = entity.velocity;

    // 1. Integrate accumulated acceleration (F / m) into velocity.
    let nextVelocity = previousVelocity.add(entity.acceleration.scale(dt));

    // 2. Apply framerate-independent exponential linear damping ONLY if configured (> 0).
    if (entity.linearDamping > 0) {
      const dampingFactor = Math.exp(-entity.linearDamping * dt);
      nextVelocity = nextVelocity.scale(dampingFactor);
    }

    // 3. Enforce maximum entity speed (allowing temporary recoil burst on Ship right after impact).
    const speedLimit =
      entity instanceof Ship && entity.impactRecoveryTimer > 0
        ? Math.max(entity.maxSpeed, entity.recoilMaxSpeed)
        : entity.maxSpeed;

    if (Number.isFinite(speedLimit)) {
      nextVelocity = nextVelocity.clampLength(speedLimit);
    }

    // 4. Snap negligible residual drift ONLY on damped bodies (never on frictionless asteroids).
    if (
      entity.linearDamping > 0 &&
      entity.acceleration.lengthSquared() <= 1e-6 &&
      nextVelocity.lengthSquared() <
        this.config.restVelocityThreshold * this.config.restVelocityThreshold
    ) {
      nextVelocity = Vector2.zero();
    }

    // 5. Midpoint position integration: x(t + dt) = x(t) + 0.5 * (v(t) + v(t + dt)) * dt
    const averageVelocity = previousVelocity.add(nextVelocity).scale(0.5);
    entity.position = entity.position.add(averageVelocity.scale(dt));
    entity.velocity = nextVelocity;

    // 6. Clear per-step forces for the next frame.
    entity.clearForces();
  }
}
