/**
 * Centralized physical, steering, recoil, and ramming parameters for the player ship.
 * Modify these values to tune spacecraft feel and impact shock response without altering system code.
 */
export interface ShipConfig {
  /** Mass of the ship (used when applying forces, collisions, and future gravity). */
  readonly mass: number;
  /** Bounding collision radius in internal world pixels. */
  readonly radius: number;
  /** Forward thrust acceleration in world pixels/s^2. */
  readonly acceleration: number;
  /** Maximum normal cruise speed in world pixels/s. */
  readonly maxSpeed: number;
  /** Maximum instantaneous knockback speed (px/s) allowed right after a heavy collision. */
  readonly recoilMaxSpeed: number;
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
  /** Multiplier amplifying the rebound impulse applied to the ship on impact for punchy knockback. */
  readonly recoilImpulseMultiplier: number;
  /** Minimum outward bounce speed (px/s) imparted to the ship so it never sticks to an asteroid. */
  readonly minBounceSpeed: number;
  /** Brief recovery duration (seconds) after an impact during which thrust is suppressed so knockback is felt. */
  readonly impactRecoveryDuration: number;
  /** Minimum cooldown (seconds) before re-triggering impact effects against the same asteroid. */
  readonly sameAsteroidImpactCooldown: number;
  /** Multiplier scaling the ship's impact destruction radius when ramming asteroids. */
  readonly destructionPower: number;
}

export const ShipValues: ShipConfig = {
  mass: 10,
  radius: 8,
  acceleration: 240,
  maxSpeed: 150,
  recoilMaxSpeed: 240,
  brakingDeceleration: 110,
  activeBrakingDeceleration: 280,
  linearDamping: 0.65,
  maxRotationSpeed: 9.5,
  rotationResponsiveness: 14,
  arrivalSlowingRadius: 42,
  arrivalStopRadius: 4,
  collisionSurfaceFriction: 0.12,
  maxCollisionImpulse: 3200,
  recoilImpulseMultiplier: 1.55,
  minBounceSpeed: 52,
  impactRecoveryDuration: 0.16,
  sameAsteroidImpactCooldown: 0.08,
  destructionPower: 1.0,
};
