import { Vector2 } from '../utils/Vector2';

export interface EntityOptions {
  readonly id: string;
  readonly position?: Vector2;
  readonly velocity?: Vector2;
  readonly rotation?: number;
  readonly mass?: number;
  readonly radius?: number;
  readonly maxSpeed?: number;
  readonly linearDamping?: number;
}

/**
 * Base physical entity in the game world.
 * Designed to support Newtonian forces, mass, gravity, and future collisions
 * without coupling to PixiJS or any rendering implementation.
 */
export class Entity {
  public readonly id: string;
  public position: Vector2;
  public velocity: Vector2;
  public acceleration: Vector2;
  public rotation: number;
  public mass: number;
  public radius: number;
  public maxSpeed: number;
  public linearDamping: number;
  public active = true;

  constructor(options: EntityOptions) {
    this.id = options.id;
    this.position = options.position ?? Vector2.zero();
    this.velocity = options.velocity ?? Vector2.zero();
    this.acceleration = Vector2.zero();
    this.rotation = options.rotation ?? 0;
    this.mass = Math.max(0.0001, options.mass ?? 1);
    this.radius = Math.max(0, options.radius ?? 1);
    this.maxSpeed = options.maxSpeed ?? Number.POSITIVE_INFINITY;
    this.linearDamping = Math.max(0, options.linearDamping ?? 0);
  }

  /**
   * Accumulates a force vector (F = m * a) for the current simulation step.
   */
  public applyForce(force: Vector2): void {
    this.acceleration = this.acceleration.add(force.scale(1 / this.mass));
  }

  /**
   * Accumulates direct acceleration (independent of mass) for the current step.
   */
  public applyAcceleration(accel: Vector2): void {
    this.acceleration = this.acceleration.add(accel);
  }

  /**
   * Resets accumulated per-step forces/accelerations after integration.
   */
  public clearForces(): void {
    this.acceleration = Vector2.zero();
  }
}
