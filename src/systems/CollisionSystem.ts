import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { ShipValues, type ShipConfig } from '../Value/Ship';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { Ship } from '../entities/Ship';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

const SEPARATION_SLOP = 0.25;
const MAX_DEEP_SEPARATION_PER_STEP = 12;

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
 * Detects and resolves collisions between the player ship and all `PHYSICS_ACTIVE` asteroids.
 *
 * Delivers a strong, visceral knockback to the ship (proportional to relative speed and mass),
 * applies an opposite Newtonian reaction impulse to the struck asteroid, prevents sticking or
 * tunneling, and suppresses duplicate impact events within a single contact window.
 */
export class CollisionSystem {
  private readonly shipConfig: ShipConfig;
  private readonly asteroidConfig: AsteroidConfig;
  private readonly recentImpactCooldowns = new Map<Asteroid, number>();

  constructor(
    shipConfig: ShipConfig = ShipValues,
    asteroidConfig: AsteroidConfig = AsteroidValues,
  ) {
    this.shipConfig = shipConfig;
    this.asteroidConfig = asteroidConfig;
  }

  /**
   * Resolves ship collisions against all active asteroids for the current frame.
   * Returns all distinct impact events triggered this step.
   */
  public updateAll(world: World, dt = 1 / 60): CollisionImpact[] {
    this.tickCooldowns(dt);

    if (!world.ship.active) {
      return [];
    }

    const impacts: CollisionImpact[] = [];
    const asteroids = world.asteroids.getAll();

    for (let i = 0; i < asteroids.length; i++) {
      const asteroid = asteroids[i]!;
      if (!asteroid.active || asteroid.state !== AsteroidState.PHYSICS_ACTIVE) {
        continue;
      }

      const impact = this.resolveShipAsteroidCollision(world.ship, asteroid);
      if (impact) {
        impacts.push(impact);
      }
    }

    return impacts;
  }

  /**
   * Convenience single-impact wrapper returning the first impact (or `null`).
   */
  public update(world: World, dt = 1 / 60): CollisionImpact | null {
    const impacts = this.updateAll(world, dt);
    return impacts[0] ?? null;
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

    // 3. Outward collision normal pointing from asteroid surface toward ship.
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

    let separationDepth = maxPenetration + SEPARATION_SLOP;
    if (asteroid.isOccupied(Math.round(rel.x), Math.round(rel.y))) {
      const radialExit = Math.max(
        separationDepth,
        asteroid.radius + ship.radius - rel.length(),
      );
      separationDepth = Math.min(radialExit, MAX_DEEP_SEPARATION_PER_STEP);
    }

    // 4. Inverse-mass positional separation so the ship never tunnels or stays embedded.
    const invMassShip = 1 / ship.mass;
    const invMassAsteroid = 1 / asteroid.mass;
    const invMassSum = invMassShip + invMassAsteroid;

    const separationVec = normal.scale(separationDepth / invMassSum);
    ship.position = ship.position.add(separationVec.scale(invMassShip));
    asteroid.position = asteroid.position.sub(
      separationVec.scale(invMassAsteroid),
    );

    // 5. Capture pre-bounce relative velocity and apply strong shock impulse when approaching.
    const relativeVelocity = ship.velocity.sub(asteroid.velocity);
    const velocityAlongNormal = relativeVelocity.dot(normal);

    if (velocityAlongNormal >= 0) {
      return null;
    }

    const relativeImpactSpeed = -velocityAlongNormal;
    const localImpactPoint = new Vector2(deepestPixelX, deepestPixelY);
    const worldImpactPoint = asteroid.position.add(localImpactPoint);

    const restitution = Math.max(
      0,
      Math.min(1.5, this.asteroidConfig.restitution),
    );
    const baseImpulse =
      (-(1 + restitution) * velocityAlongNormal) / invMassSum;

    // Asteroid receives physically consistent opposite impulse weighted by its mass.
    const asteroidImpulseMag = Math.min(
      baseImpulse,
      this.shipConfig.maxCollisionImpulse,
    );
    asteroid.velocity = asteroid.velocity
      .sub(normal.scale(asteroidImpulseMag * invMassAsteroid))
      .clampLength(asteroid.maxSpeed);

    // Ship receives amplified recoil impulse so impacts feel punchy and never stick.
    const shipImpulseMag = Math.min(
      baseImpulse * Math.max(1, this.shipConfig.recoilImpulseMultiplier),
      this.shipConfig.maxCollisionImpulse,
    );
    let nextShipVelocity = ship.velocity.add(
      normal.scale(shipImpulseMag * invMassShip),
    );

    // Guarantee crisp outward separation speed relative to the asteroid surface.
    const postRelNormalSpeed = nextShipVelocity
      .sub(asteroid.velocity)
      .dot(normal);
    const minOutwardBounce = Math.max(
      this.shipConfig.minBounceSpeed *
        Math.min(1, Math.max(0.35, relativeImpactSpeed / 40)),
      relativeImpactSpeed * 0.75,
    );
    if (postRelNormalSpeed < minOutwardBounce) {
      nextShipVelocity = nextShipVelocity.add(
        normal.scale(minOutwardBounce - postRelNormalSpeed),
      );
    }

    // Subtle tangential friction at impact instant.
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
        asteroidImpulseMag * surfaceFriction,
        maxFrictionImpulse,
      );
      const frictionImpulse = tangentDir.scale(frictionMag);

      nextShipVelocity = nextShipVelocity.sub(
        frictionImpulse.scale(invMassShip),
      );
      asteroid.velocity = asteroid.velocity
        .add(frictionImpulse.scale(invMassAsteroid))
        .clampLength(asteroid.maxSpeed);
    }

    ship.impactRecoveryTimer = Math.max(
      ship.impactRecoveryTimer,
      this.shipConfig.impactRecoveryDuration,
    );
    ship.velocity = nextShipVelocity.clampLength(
      Math.max(ship.maxSpeed, ship.recoilMaxSpeed),
    );

    // Suppress artificial repeated impact events within the same brief contact window.
    if ((this.recentImpactCooldowns.get(asteroid) ?? 0) > 0) {
      return null;
    }
    this.recentImpactCooldowns.set(
      asteroid,
      this.shipConfig.sameAsteroidImpactCooldown,
    );

    return {
      asteroid,
      localImpactPoint,
      worldImpactPoint,
      normal,
      relativeVelocity,
      relativeImpactSpeed,
    };
  }

  private tickCooldowns(dt: number): void {
    if (dt <= 0 || this.recentImpactCooldowns.size === 0) {
      return;
    }
    for (const [id, remaining] of this.recentImpactCooldowns) {
      const next = remaining - dt;
      if (next <= 0) {
        this.recentImpactCooldowns.delete(id);
      } else {
        this.recentImpactCooldowns.set(id, next);
      }
    }
  }
}
