import { Ship } from '../entities/Ship';
import {
  normalizeAngle,
  shortestAngleDelta,
  Vector2,
} from '../utils/Vector2';
import { World } from '../world/World';
import type { InputState } from './InputSystem';

export interface ShipControlInput {
  readonly targetWorldPosition: Vector2;
  readonly isThrusting: boolean;
  readonly isBraking?: boolean;
}

const MIN_AIM_DISTANCE = 0.5;

/**
 * Translates player steering commands into smooth ship rotation, forward thrust
 * acceleration, arrival throttling, and progressive braking.
 *
 * Kept completely decoupled from DOM and PixiJS for deterministic unit testing.
 */
export class MovementSystem {
  public update(world: World, input: InputState, dt: number): void {
    const targetWorldPosition = world.camera.screenToWorld(
      input.pointerScreenPosition,
    );

    this.updateShip(
      world.ship,
      {
        targetWorldPosition,
        isThrusting: input.isPrimaryDown,
        isBraking: input.isBrakingDown,
      },
      dt,
    );
  }

  public updateShip(ship: Ship, control: ShipControlInput, dt: number): void {
    if (!ship.active || dt <= 0) {
      return;
    }

    const toTarget = control.targetWorldPosition.sub(ship.position);
    const distance = toTarget.length();

    this.rotateTowardsTarget(ship, toTarget, distance, dt);

    // During post-impact shockwave recovery, let knockback velocity carry the ship away cleanly
    // instead of letting held thrust or arrival-braking glue the ship to the asteroid surface.
    if (ship.impactRecoveryTimer > 0) {
      ship.impactRecoveryTimer = Math.max(0, ship.impactRecoveryTimer - dt);
      ship.isThrusting = false;
      ship.thrustLevel = 0;
      return;
    }

    const wantsBrake = Boolean(control.isBraking);
    const wantsThrust =
      control.isThrusting && !wantsBrake && distance > ship.arrivalStopRadius;

    if (wantsThrust) {
      this.applyThrustTowardsTarget(ship, toTarget, distance, dt);
    } else {
      ship.isThrusting = false;
      ship.thrustLevel = 0;
      const decelRate = wantsBrake
        ? ship.activeBrakingDeceleration
        : ship.brakingDeceleration;
      this.applyProgressiveBraking(ship, decelRate, dt);
    }
  }

  /**
   * Framerate-independent smooth angular tracking capped by `maxRotationSpeed`.
   */
  private rotateTowardsTarget(
    ship: Ship,
    toTarget: Vector2,
    distance: number,
    dt: number,
  ): void {
    if (distance <= MIN_AIM_DISTANCE) {
      return;
    }

    const desiredAngle = toTarget.angle();
    const angleDelta = shortestAngleDelta(ship.rotation, desiredAngle);
    if (Math.abs(angleDelta) <= 1e-6) {
      ship.rotation = desiredAngle;
      return;
    }

    const smoothStep =
      angleDelta * (1 - Math.exp(-ship.rotationResponsiveness * dt));
    const maxStep = ship.maxRotationSpeed * dt;
    const clampedStep =
      Math.abs(smoothStep) > maxStep
        ? Math.sign(angleDelta) * maxStep
        : smoothStep;

    ship.rotation = normalizeAngle(ship.rotation + clampedStep);
  }

  /**
   * Applies forward propulsion scaled by nose alignment and smooth arrival proximity.
   */
  private applyThrustTowardsTarget(
    ship: Ship,
    toTarget: Vector2,
    distance: number,
    dt: number,
  ): void {
    const targetDirection = toTarget.scale(1 / distance);
    const heading = Vector2.fromAngle(ship.rotation);

    // Thrust is strongest when aligned with the target, while allowing graceful curved turns.
    const alignment = Math.max(0.2, (heading.dot(targetDirection) + 1) * 0.5);

    let arrivalThrottle = 1;
    if (distance < ship.arrivalSlowingRadius) {
      const span = Math.max(
        1,
        ship.arrivalSlowingRadius - ship.arrivalStopRadius,
      );
      arrivalThrottle = Math.max(
        0,
        Math.min(1, (distance - ship.arrivalStopRadius) / span),
      );
    }

    const thrustRatio = alignment * arrivalThrottle;

    // Inside the arrival zone, match target approach speed smoothly without overshooting.
    if (distance < ship.arrivalSlowingRadius) {
      const desiredSpeed = ship.maxSpeed * arrivalThrottle * alignment;
      const desiredVelocity = heading.scale(desiredSpeed);
      const velocityError = desiredVelocity.sub(ship.velocity);
      const errorMagnitude = velocityError.length();

      if (errorMagnitude > 1e-5) {
        const isAccelerating = desiredVelocity.lengthSquared() > ship.velocity.lengthSquared();
        const maxAccelRate = isAccelerating
          ? ship.thrustAcceleration
          : ship.activeBrakingDeceleration;
        const maxDeltaV = Math.min(errorMagnitude, maxAccelRate * dt);
        ship.applyAcceleration(
          velocityError.scale(maxDeltaV / (errorMagnitude * dt)),
        );
        ship.isThrusting = isAccelerating && thrustRatio > 0.05;
        ship.thrustLevel = ship.isThrusting ? thrustRatio : 0;
      } else {
        ship.isThrusting = false;
        ship.thrustLevel = 0;
      }
      return;
    }

    ship.isThrusting = thrustRatio > 0.02;
    ship.thrustLevel = thrustRatio;

    // Propel along ship heading so rotation + inertia create physical flight arcs.
    const thrustForce = heading.scale(
      ship.thrustAcceleration * thrustRatio * ship.mass,
    );
    ship.applyForce(thrustForce);
  }

  /**
   * Smoothly decelerates current velocity toward zero without reversing direction.
   */
  private applyProgressiveBraking(
    ship: Ship,
    decelerationRate: number,
    dt: number,
  ): void {
    const speed = ship.velocity.length();
    if (speed <= 1e-6 || decelerationRate <= 0) {
      return;
    }

    const maxSpeedDrop = Math.min(speed, decelerationRate * dt);
    const brakingAccel = ship.velocity.scale(-maxSpeedDrop / (speed * dt));
    ship.applyAcceleration(brakingAccel);
  }
}
