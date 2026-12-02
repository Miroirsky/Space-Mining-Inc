import { ShipValues, type ShipConfig } from '../Value/Ship';
import { Vector2 } from '../utils/Vector2';
import { Entity } from './Entity';

/**
 * Player-controlled spacecraft entity.
 * Holds physical, propulsion, upgrade-scaled speed, and post-collision recoil state.
 */
export class Ship extends Entity {
  private readonly baseConfig: ShipConfig;

  public thrustAcceleration: number;
  public recoilMaxSpeed: number;
  public brakingDeceleration: number;
  public activeBrakingDeceleration: number;
  public maxRotationSpeed: number;
  public rotationResponsiveness: number;
  public arrivalSlowingRadius: number;
  public arrivalStopRadius: number;

  /** Remaining seconds of post-impact thruster suppression so collision knockback is clearly felt. */
  public impactRecoveryTimer = 0;

  /** Normalized thruster intensity in [0, 1] for visual feedback. */
  public thrustLevel = 0;

  /** Whether the main thruster is firing this frame. */
  public isThrusting = false;

  constructor(
    position: Vector2 = Vector2.zero(),
    config: ShipConfig = ShipValues,
  ) {
    super({
      id: 'player-ship',
      position,
      rotation: -Math.PI / 2,
      mass: config.mass,
      radius: config.radius,
      maxSpeed: config.maxSpeed,
      linearDamping: config.linearDamping,
    });

    this.baseConfig = config;
    this.thrustAcceleration = config.acceleration;
    this.recoilMaxSpeed = config.recoilMaxSpeed;
    this.brakingDeceleration = config.brakingDeceleration;
    this.activeBrakingDeceleration = config.activeBrakingDeceleration;
    this.maxRotationSpeed = config.maxRotationSpeed;
    this.rotationResponsiveness = config.rotationResponsiveness;
    this.arrivalSlowingRadius = config.arrivalSlowingRadius;
    this.arrivalStopRadius = config.arrivalStopRadius;
  }

  /**
   * Immediately scales ship maximum speed and propulsion rates from the Speed upgrade multiplier.
   */
  public applySpeedMultiplier(multiplier: number): void {
    const safeMult = Math.max(0.1, multiplier);
    this.maxSpeed = this.baseConfig.maxSpeed * safeMult;
    this.thrustAcceleration = this.baseConfig.acceleration * safeMult;
    this.brakingDeceleration = this.baseConfig.brakingDeceleration * safeMult;
    this.activeBrakingDeceleration =
      this.baseConfig.activeBrakingDeceleration * safeMult;
    this.recoilMaxSpeed = Math.max(
      this.baseConfig.recoilMaxSpeed,
      this.maxSpeed * 1.35,
    );
  }
}
