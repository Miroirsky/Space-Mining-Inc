import { GameConfig, type PhysicsConfig } from '../core/GameConfig';
import { Entity } from '../entities/Entity';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

/**
 * Integrates forces, accelerations, damping, and velocities for all world entities.
 *
 * Uses midpoint (trapezoidal) position integration and exponential damping so
 * motion remains consistent regardless of monitor refresh rate.
 * Designed to accommodate mutual gravitational forces and collisions in later milestones.
 */
export class PhysicsSystem {
  private readonly config: PhysicsConfig;

  constructor(config: PhysicsConfig = GameConfig.physics) {
    this.config = config;
  }

  public update(world: World, dt: number): void {
    if (dt <= 0) {
      return;
    }

    // Future hook: compute mutual gravitational forces F = G * (m1 * m2) / r^2 here
    // before integrating entity velocities and positions.

    for (const entity of world.getEntities()) {
      if (!entity.active) {
        continue;
      }
      this.integrateEntity(entity, dt);
    }
  }

  public integrateEntity(entity: Entity, dt: number): void {
    if (!entity.active || dt <= 0) {
      return;
    }

    const previousVelocity = entity.velocity;

    // 1. Integrate accumulated acceleration (F / m) into velocity.
    let nextVelocity = previousVelocity.add(entity.acceleration.scale(dt));

    // 2. Apply framerate-independent exponential linear damping (light space inertia).
    if (entity.linearDamping > 0) {
      const dampingFactor = Math.exp(-entity.linearDamping * dt);
      nextVelocity = nextVelocity.scale(dampingFactor);
    }

    // 3. Enforce maximum entity speed.
    if (Number.isFinite(entity.maxSpeed)) {
      nextVelocity = nextVelocity.clampLength(entity.maxSpeed);
    }

    // 4. Snap negligible residual drift to rest when no acceleration is acting.
    if (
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
