/**
 * Centralized physical, steering, and ramming parameters for the player ship.
 * Modify these values to tune spacecraft feel and impact destruction power without altering system code.
 */
export interface ShipConfig {
  /** Mass of the ship (used when applying forces, collisions, and future gravity). */
  readonly mass: number;
  /** Bounding collision radius in internal world pixels. */
  readonly radius: number;
  /** Forward thrust acceleration in world pixels/s^2. */
  readonly acceleration: number;
  /** Maximum cruise speed in world pixels/s. */
  readonly maxSpeed: number;
  /** Progressive braking deceleration (world pixels/s^2) when thrust is released. */
  readonly brakingDeceleration: number;
  /** Stronger deceleration (world pixels/s^2) when active brake is held. */
  readonly activeBrakingDeceleration: number;
  /** Subtle passive space drag (1/s) giving light inertia while thrusting. */
  readonly linearDamping: number;
  /** Maximum angular turn rate in radians/s. */
  readonly maxRotationSpeed: number;
  /** Angular responsiveness factor (1/s) for smooth deceleration near target angle. */
  readonly rotationResponsiveness: number;
  /** Distance (px) within which the ship progressively throttles down toward the cursor. */
  readonly arrivalSlowingRadius: number;
  /** Deadzone distance (px) around the cursor where thrust stops cleanly. */
  readonly arrivalStopRadius: number;
  /** Tangential contact friction [0, 1] applied to glancing impacts against asteroids. */
  readonly collisionSurfaceFriction: number;
  /** Maximum impulse magnitude per collision step to prevent excessive velocity spikes. */
  readonly maxCollisionImpulse: number;
  /** Multiplier scaling the ship's impact destruction radius when ramming asteroids. */
  readonly destructionPower: number;
}

export const ShipValues: ShipConfig = {
  mass: 10,
  radius: 8,
  acceleration: 240,
  maxSpeed: 150,
  brakingDeceleration: 110,
  activeBrakingDeceleration: 280,
  linearDamping: 0.65,
  maxRotationSpeed: 9.5,
  rotationResponsiveness: 14,
  arrivalSlowingRadius: 42,
  arrivalStopRadius: 4,
  collisionSurfaceFriction: 0.12,
  maxCollisionImpulse: 2200,
  destructionPower: 1.0,
};
