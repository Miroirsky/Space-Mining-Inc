/**
 * Immutable 2D vector and angle math utilities.
 * Kept free of rendering dependencies so physics and movement remain pure and testable.
 */
export class Vector2 {
  public readonly x: number;
  public readonly y: number;

  constructor(x = 0, y = 0) {
    this.x = x;
    this.y = y;
  }

  public static zero(): Vector2 {
    return new Vector2(0, 0);
  }

  public static fromAngle(radians: number, length = 1): Vector2 {
    return new Vector2(Math.cos(radians) * length, Math.sin(radians) * length);
  }

  public clone(): Vector2 {
    return new Vector2(this.x, this.y);
  }

  public add(other: Vector2): Vector2 {
    return new Vector2(this.x + other.x, this.y + other.y);
  }

  public sub(other: Vector2): Vector2 {
    return new Vector2(this.x - other.x, this.y - other.y);
  }

  public scale(scalar: number): Vector2 {
    return new Vector2(this.x * scalar, this.y * scalar);
  }

  public dot(other: Vector2): number {
    return this.x * other.x + this.y * other.y;
  }

  public lengthSquared(): number {
    return this.x * this.x + this.y * this.y;
  }

  public length(): number {
    return Math.hypot(this.x, this.y);
  }

  public distanceSquaredTo(other: Vector2): number {
    const dx = other.x - this.x;
    const dy = other.y - this.y;
    return dx * dx + dy * dy;
  }

  public distanceTo(other: Vector2): number {
    return Math.hypot(other.x - this.x, other.y - this.y);
  }

  public normalize(): Vector2 {
    const len = this.length();
    if (len <= 1e-8) {
      return Vector2.zero();
    }
    return new Vector2(this.x / len, this.y / len);
  }

  public clampLength(maxLength: number): Vector2 {
    if (maxLength <= 0) {
      return Vector2.zero();
    }
    const lenSq = this.lengthSquared();
    if (lenSq <= maxLength * maxLength) {
      return this;
    }
    const len = Math.sqrt(lenSq);
    return new Vector2((this.x / len) * maxLength, (this.y / len) * maxLength);
  }

  public moveTowards(target: Vector2, maxDelta: number): Vector2 {
    if (maxDelta <= 0) {
      return this;
    }
    const delta = target.sub(this);
    const dist = delta.length();
    if (dist <= maxDelta || dist <= 1e-8) {
      return target;
    }
    return this.add(delta.scale(maxDelta / dist));
  }

  public lerp(target: Vector2, t: number): Vector2 {
    const clamped = Math.max(0, Math.min(1, t));
    return new Vector2(
      this.x + (target.x - this.x) * clamped,
      this.y + (target.y - this.y) * clamped,
    );
  }

  public angle(): number {
    return Math.atan2(this.y, this.x);
  }

  public equals(other: Vector2, epsilon = 1e-6): boolean {
    return (
      Math.abs(this.x - other.x) <= epsilon &&
      Math.abs(this.y - other.y) <= epsilon
    );
  }
}

/**
 * Normalizes any angle in radians into the [-PI, PI] interval.
 */
export function normalizeAngle(radians: number): number {
  const twoPi = Math.PI * 2;
  let wrapped = (radians + Math.PI) % twoPi;
  if (wrapped < 0) {
    wrapped += twoPi;
  }
  return wrapped - Math.PI;
}

/**
 * Computes the shortest signed angular difference from `current` to `target` in [-PI, PI].
 */
export function shortestAngleDelta(current: number, target: number): number {
  return normalizeAngle(target - current);
}
