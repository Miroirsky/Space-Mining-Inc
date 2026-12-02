import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { ShipValues, type ShipConfig } from '../Value/Ship';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { Ship } from '../entities/Ship';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

const SEPARATION_SLOP = 0.04;
const MAX_DEEP_SEPARATION_PER_STEP = 10;

export interface CollisionImpact {
  readonly asteroid: Asteroid;
  /** Exact impact center in asteroid-local pixel coordinates. */
  readonly localImpactPoint: Vector2;
  /** Exact impact center in world coordinates. */
  readonly worldImpactPoint: Vector2;
  /** Outward surface normal pointing from the asteroid toward the ship. */
  readonly normal: Vector2;
  /** Pre-bounce relative velocity vector (`shipVelocity - asteroidVelocity`). */
  readonly relativeVelocity: Vector2;
  /** Pre-bounce relative approach speed along the collision normal (`> 0`). */
  readonly relativeImpactSpeed: number;
}

/**
 * Detects and resolves collisions between the player ship and solidified asteroids (`PHYSICS_ACTIVE`),
 * reporting the exact contact point and pre-bounce relative impact velocity for downstream systems.
 */
export class CollisionSystem {
  private readonly shipConfig: ShipConfig;
  private readonly asteroidConfig: AsteroidConfig;

  constructor(
    shipConfig: ShipConfig = ShipValues,
    asteroidConfig: AsteroidConfig = AsteroidValues,
  ) {
    this.shipConfig = shipConfig;
    this.asteroidConfig = asteroidConfig;
  }

  public update(world: World): CollisionImpact | null {
    const asteroid = world.asteroid;
    if (
      !asteroid ||
      !asteroid.active ||
      asteroid.state !== AsteroidState.PHYSICS_ACTIVE ||
      !world.ship.active
    ) {
      return null;
    }

    return this.resolveShipAsteroidCollision(world.ship, asteroid);
  }

  public resolveShipAsteroidCollision(
    ship: Ship,
    asteroid: Asteroid,
  ): CollisionImpact | null {
    if (
      asteroid.state !== AsteroidState.PHYSICS_ACTIVE ||
      asteroid.size === 0
    ) {
      return null;
    }

    // 1. Broadphase circle check in asteroid-local space.
    const rel = ship.position.sub(asteroid.position);
    const broadphaseReach = ship.radius + asteroid.radius + 1.5;
    if (rel.lengthSquared() > broadphaseReach * broadphaseReach) {
      return null;
    }

    // 2. Narrowphase scan over occupied asteroid pixels within the ship's hull radius.
    const half = asteroid.gridHalfExtent;
    const minGX = Math.max(-half, Math.floor(rel.x - ship.radius - 1));
    const maxGX = Math.min(half, Math.ceil(rel.x + ship.radius + 1));
    const minGY = Math.max(-half, Math.floor(rel.y - ship.radius - 1));
    const maxGY = Math.min(half, Math.ceil(rel.y + ship.radius + 1));

    const shipRadiusSq = ship.radius * ship.radius;

    let overlapCount = 0;
    let sumOverlapX = 0;
    let sumOverlapY = 0;
    let maxPenetration = 0;
    let deepestNormalX = 0;
    let deepestNormalY = 0;
    let deepestPixelX = 0;
    let deepestPixelY = 0;

    for (let gy = minGY; gy <= maxGY; gy++) {
      for (let gx = minGX; gx <= maxGX; gx++) {
        if (!asteroid.isOccupied(gx, gy)) {
          continue;
        }

        // Closest point on the 1x1 pixel box [gx - 0.5, gx + 0.5] x [gy - 0.5, gy + 0.5]
        const closestX = Math.max(gx - 0.5, Math.min(gx + 0.5, rel.x));
        const closestY = Math.max(gy - 0.5, Math.min(gy + 0.5, rel.y));
        const dx = rel.x - closestX;
        const dy = rel.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < shipRadiusSq) {
          overlapCount += 1;
          sumOverlapX += gx;
          sumOverlapY += gy;

          let penetration: number;
          let nx: number;
          let ny: number;

          if (distSq > 1e-8) {
            const dist = Math.sqrt(distSq);
            penetration = ship.radius - dist;
            nx = dx / dist;
            ny = dy / dist;
          } else {
            penetration = ship.radius + 0.5;
            const centerLen = Math.hypot(rel.x - gx, rel.y - gy);
            if (centerLen > 1e-6) {
              nx = (rel.x - gx) / centerLen;
              ny = (rel.y - gy) / centerLen;
            } else {
              nx = 1;
              ny = 0;
            }
          }

          if (penetration > maxPenetration) {
            maxPenetration = penetration;
            deepestNormalX = nx;
            deepestNormalY = ny;
            deepestPixelX = gx;
            deepestPixelY = gy;
          }
        }
      }
    }

    if (overlapCount === 0) {
      return null;
    }

    // 3. Determine stable outward collision normal (pointing from asteroid contact toward ship).
    const avgContactX = sumOverlapX / overlapCount;
    const avgContactY = sumOverlapY / overlapCount;
    const centroidVec = new Vector2(rel.x - avgContactX, rel.y - avgContactY);

    let normal: Vector2;
    if (centroidVec.lengthSquared() > 1e-4) {
      normal = centroidVec.normalize();
    } else if (deepestNormalX !== 0 || deepestNormalY !== 0) {
      normal = new Vector2(deepestNormalX, deepestNormalY).normalize();
    } else if (rel.lengthSquared() > 1e-4) {
      normal = rel.normalize();
    } else {
      normal = Vector2.fromAngle(ship.rotation);
    }

    // Handle rare case where ship was left stationary inside the asteroid while it solidified.
    let separationDepth = maxPenetration + SEPARATION_SLOP;
    if (asteroid.isOccupied(Math.round(rel.x), Math.round(rel.y))) {
      const radialExit = Math.max(
        separationDepth,
        asteroid.radius + ship.radius - rel.length(),
      );
      separationDepth = Math.min(radialExit, MAX_DEEP_SEPARATION_PER_STEP);
    }

    // 4. Inverse-mass positional separation to prevent tunneling through the asteroid.
    const invMassShip = 1 / ship.mass;
    const invMassAsteroid = 1 / asteroid.mass;
    const invMassSum = invMassShip + invMassAsteroid;

    const separationVec = normal.scale(separationDepth / invMassSum);
    ship.position = ship.position.add(separationVec.scale(invMassShip));
    asteroid.position = asteroid.position.sub(
      separationVec.scale(invMassAsteroid),
    );

    // 5. Capture pre-bounce relative velocity and resolve Newtonian impulse when approaching.
    const relativeVelocity = ship.velocity.sub(asteroid.velocity);
    const velocityAlongNormal = relativeVelocity.dot(normal);

    if (velocityAlongNormal >= 0) {
      // Bodies are already separating; positional overlap resolved without new impact event.
      return null;
    }

    const relativeImpactSpeed = -velocityAlongNormal;
    const localImpactPoint = new Vector2(deepestPixelX, deepestPixelY);
    const worldImpactPoint = asteroid.position.add(localImpactPoint);

    const restitution = Math.max(
      0,
      Math.min(1, this.asteroidConfig.restitution),
    );
    const rawImpulse =
      (-(1 + restitution) * velocityAlongNormal) / invMassSum;
    const impulseMagnitude = Math.min(
      rawImpulse,
      this.shipConfig.maxCollisionImpulse,
    );

    const impulse = normal.scale(impulseMagnitude);
    ship.velocity = ship.velocity
      .add(impulse.scale(invMassShip))
      .clampLength(ship.maxSpeed);
    asteroid.velocity = asteroid.velocity
      .sub(impulse.scale(invMassAsteroid))
      .clampLength(asteroid.maxSpeed);

    // Subtle tangential contact friction on glancing blows (strictly at impact, zero space drag).
    const tangentVelocity = relativeVelocity.sub(
      normal.scale(velocityAlongNormal),
    );
    const tangentSpeed = tangentVelocity.length();
    const surfaceFriction = Math.max(
      0,
      this.shipConfig.collisionSurfaceFriction,
    );

    if (tangentSpeed > 1e-5 && surfaceFriction > 0) {
      const tangentDir = tangentVelocity.scale(1 / tangentSpeed);
      const maxFrictionImpulse = tangentSpeed / invMassSum;
      const frictionMag = Math.min(
        impulseMagnitude * surfaceFriction,
        maxFrictionImpulse,
      );
      const frictionImpulse = tangentDir.scale(frictionMag);

      ship.velocity = ship.velocity
        .sub(frictionImpulse.scale(invMassShip))
        .clampLength(ship.maxSpeed);
      asteroid.velocity = asteroid.velocity
        .add(frictionImpulse.scale(invMassAsteroid))
        .clampLength(asteroid.maxSpeed);
    }

    return {
      asteroid,
      localImpactPoint,
      worldImpactPoint,
      normal,
      relativeVelocity,
      relativeImpactSpeed,
    };
  }
}
