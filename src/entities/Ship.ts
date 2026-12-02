import { GameConfig, type ShipConfig } from '../core/GameConfig';
import { Vector2 } from '../utils/Vector2';
import { Entity } from './Entity';

/**
 * Player-controlled spacecraft entity.
 * Holds physical & propulsion state while keeping steering rules in MovementSystem.
 */
export class Ship extends Entity {
  public thrustAcceleration: number;
  public brakingDeceleration: number;
  public activeBrakingDeceleration: number;
  public maxRotationSpeed: number;
  public rotationResponsiveness: number;
  public arrivalSlowingRadius: number;
  public arrivalStopRadius: number;

  /** Normalized thruster intensity in [0, 1] for visual feedback. */
  public thrustLevel = 0;

  /** Whether the main thruster is firing this frame. */
  public isThrusting = false;

  constructor(
    position: Vector2 = Vector2.zero(),
    config: ShipConfig = GameConfig.ship,
  ) {
    super({
      id: 'player-ship',
      position,
      rotation: -Math.PI / 2, // Initially facing upward in world space
      mass: config.mass,
      radius: config.radius,
      maxSpeed: config.maxSpeed,
      linearDamping: config.linearDamping,
    });

    this.thrustAcceleration = config.acceleration;
    this.brakingDeceleration = config.brakingDeceleration;
    this.activeBrakingDeceleration = config.activeBrakingDeceleration;
    this.maxRotationSpeed = config.maxRotationSpeed;
    this.rotationResponsiveness = config.rotationResponsiveness;
    this.arrivalSlowingRadius = config.arrivalSlowingRadius;
    this.arrivalStopRadius = config.arrivalStopRadius;
  }
}
