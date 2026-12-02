import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';

export interface InterAsteroidCollisionEvent {
  readonly type: 'merged' | 'destroyed' | 'bounced';
  readonly worldPoint: Vector2;
  readonly normal: Vector2;
  readonly relativeImpactSpeed: number;
  readonly destroyedPixels: number;
}

const PIXEL_TOUCH_DISTANCE_SQ = 1.2 * 1.2;

/**
 * Detects and resolves collisions between `PHYSICS_ACTIVE` asteroids:
 * - Below `interAsteroidMergeMinSpeed` (or during post-split immunity): gentle elastic separation.
 * - Between `interAsteroidMergeMinSpeed` and `interAsteroidDestructionSpeed`: inelastic FUSION
 *   into a single compact asteroid conserving exact pixel count (`A.size + B.size`) and momentum.
 * - At or above `interAsteroidDestructionSpeed`: violent MUTUAL DESTRUCTION carving craters
 *   into both asteroids proportional to impact violence and yielding 1 Stone per destroyed pixel.
 */
export class AsteroidCollisionSystem {
  private readonly config: AsteroidConfig;

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
  }

  public update(world: World): InterAsteroidCollisionEvent[] {
    const allAsteroids = world.asteroids.getAll();
    if (allAsteroids.length < 2) {
      return [];
    }

    // Snapshot current active PHYSICS_ACTIVE asteroids so merges/removals don't invalidate iteration.
    const candidates: Asteroid[] = [];
    for (let i = 0; i < allAsteroids.length; i++) {
      const ast = allAsteroids[i]!;
      if (
        ast.active &&
        ast.state === AsteroidState.PHYSICS_ACTIVE &&
        ast.size > 0
      ) {
        candidates.push(ast);
      }
    }

    if (candidates.length < 2) {
      return [];
    }

    const events: InterAsteroidCollisionEvent[] = [];
    const consumed = new Set<number>();

    for (let i = 0; i < candidates.length; i++) {
      const astA = candidates[i]!;
      if (!astA.active || consumed.has(astA.generationId)) {
        continue;
      }

      for (let j = i + 1; j < candidates.length; j++) {
        const astB = candidates[j]!;
        if (!astB.active || consumed.has(astB.generationId)) {
          continue;
        }

        const event = this.resolvePair(world, astA, astB, consumed);
        if (event) {
          events.push(event);
          if (consumed.has(astA.generationId)) {
            break;
          }
        }
      }
    }

    return events;
  }

  private resolvePair(
    world: World,
    astA: Asteroid,
    astB: Asteroid,
    consumed: Set<number>,
  ): InterAsteroidCollisionEvent | null {
    // 1. Fast circle broadphase.
    const delta = astB.position.sub(astA.position);
    const reach = astA.radius + astB.radius + 1.5;
    if (delta.lengthSquared() > reach * reach) {
      return null;
    }

    // 2. Pixel-accurate narrowphase scanning the smaller asteroid against the larger grid.
    const contactWorldPoint = this.findPixelContactWorldPoint(astA, astB);
    if (!contactWorldPoint) {
      return null;
    }

    const normalAB =
      delta.lengthSquared() > 1e-6 ? delta.normalize() : new Vector2(1, 0);
    const relVelocity = astB.velocity.sub(astA.velocity);
    const velAlongNormal = relVelocity.dot(normalAB);
    const approachSpeed = -velAlongNormal;

    if (approachSpeed <= 0) {
      // Gently prevent persistent overlap when already drifting apart.
      this.applyPositionalNudge(astA, astB, normalAB, 0.2);
      return null;
    }

    // Regime 3 — Violent collision: mutual destruction + rebound + Stone harvest.
    if (approachSpeed >= this.config.interAsteroidDestructionSpeed) {
      const destroyedPixels = this.destroyMutuallyAndBounce(
        world,
        astA,
        astB,
        contactWorldPoint,
        normalAB,
        approachSpeed,
        consumed,
      );

      return {
        type: 'destroyed',
        worldPoint: contactWorldPoint,
        normal: normalAB,
        relativeImpactSpeed: approachSpeed,
        destroyedPixels,
      };
    }

    // Regime 2 — Moderate collision: stick together & compact into a single asteroid.
    const canFuse =
      approachSpeed >= this.config.interAsteroidMergeMinSpeed &&
      astA.mergeImmunityTimer <= 0 &&
      astB.mergeImmunityTimer <= 0;

    if (canFuse) {
      this.fuseAsteroids(world, astA, astB, consumed);
      return {
        type: 'merged',
        worldPoint: contactWorldPoint,
        normal: normalAB,
        relativeImpactSpeed: approachSpeed,
        destroyedPixels: 0,
      };
    }

    // Regime 1 — Gentle bump (or post-split immunity): soft elastic bounce.
    this.bouncePair(astA, astB, normalAB, velAlongNormal, 0.55);
    this.applyPositionalNudge(astA, astB, normalAB, 0.8);

    return {
      type: 'bounced',
      worldPoint: contactWorldPoint,
      normal: normalAB,
      relativeImpactSpeed: approachSpeed,
      destroyedPixels: 0,
    };
  }

  private findPixelContactWorldPoint(
    astA: Asteroid,
    astB: Asteroid,
  ): Vector2 | null {
    const smaller = astA.size <= astB.size ? astA : astB;
    const larger = smaller === astA ? astB : astA;
    const offset = smaller.position.sub(larger.position);

    let sumWorldX = 0;
    let sumWorldY = 0;
    let count = 0;

    const pixels = smaller.settledPixels;
    for (let i = 0; i < pixels.length; i++) {
      const px = pixels[i]!;
      const lx = px.x + offset.x;
      const ly = px.y + offset.y;

      if (larger.hasContactNear(lx, ly, PIXEL_TOUCH_DISTANCE_SQ)) {
        sumWorldX += smaller.position.x + px.x;
        sumWorldY += smaller.position.y + px.y;
        count += 1;
      }
    }

    if (count === 0) {
      return null;
    }

    return new Vector2(sumWorldX / count, sumWorldY / count);
  }

  /**
   * Fuses `astA` and `astB` into a single asteroid conserving 100% of pixels and linear momentum,
   * then triggers Falling Sand compaction (`COMPRESSING`) so they form a compact body.
   */
  private fuseAsteroids(
    world: World,
    astA: Asteroid,
    astB: Asteroid,
    consumed: Set<number>,
  ): Asteroid {
    const totalPixels = astA.size + astB.size;
    const totalMass = astA.mass + astB.mass;

    const mergedVelocity = astA.velocity
      .scale(astA.mass / totalMass)
      .add(astB.velocity.scale(astB.mass / totalMass))
      .clampLength(this.config.maxSpeed);

    const mergedPosition = astA.position
      .scale(astA.size / totalPixels)
      .add(astB.position.scale(astB.size / totalPixels));

    const merged = new Asteroid(
      world.asteroids.allocateId(),
      totalPixels,
      mergedPosition,
      this.config,
    );
    merged.velocity = mergedVelocity;

    for (let i = 0; i < astA.settledPixels.length; i++) {
      const px = astA.settledPixels[i]!;
      const gx = Math.round(astA.position.x + px.x - mergedPosition.x);
      const gy = Math.round(astA.position.y + px.y - mergedPosition.y);
      merged.addSettledPixelNearestFree(gx, gy, px.color, px.mineral);
    }

    for (let i = 0; i < astB.settledPixels.length; i++) {
      const px = astB.settledPixels[i]!;
      const gx = Math.round(astB.position.x + px.x - mergedPosition.x);
      const gy = Math.round(astB.position.y + px.y - mergedPosition.y);
      merged.addSettledPixelNearestFree(gx, gy, px.color, px.mineral);
    }

    merged.transitionToCompressing();

    consumed.add(astA.generationId);
    consumed.add(astB.generationId);
    astA.active = false;
    astB.active = false;
    world.asteroids.remove(astA);
    world.asteroids.remove(astB);
    world.asteroids.add(merged);

    return merged;
  }

  private destroyMutuallyAndBounce(
    world: World,
    astA: Asteroid,
    astB: Asteroid,
    contactWorldPoint: Vector2,
    normalAB: Vector2,
    approachSpeed: number,
    consumed: Set<number>,
  ): number {
    const minS = this.config.interAsteroidDestructionSpeed;
    const maxS = Math.max(
      minS + 1,
      this.config.interAsteroidMaxDestructionSpeed,
    );
    const ratio = Math.max(0, Math.min(1, (approachSpeed - minS) / (maxS - minS)));

    const minR = Math.max(0.5, this.config.minDestructionRadius);
    const maxR = Math.max(minR, this.config.maxDestructionRadius * 1.5);
    const craterRadius =
      (minR + (maxR - minR) * (0.28 + 0.72 * ratio)) *
      Math.max(0.1, this.config.interAsteroidDestructionScale);

    // Bounce before removing pixels so momentum exchange reflects impact masses.
    this.bouncePair(astA, astB, normalAB, -approachSpeed, 0.65);
    this.applyPositionalNudge(astA, astB, normalAB, 1.5);

    const localContactA = contactWorldPoint.sub(astA.position);
    const localContactB = contactWorldPoint.sub(astB.position);

    const destroyedA = astA.removePixelsInRadius(
      localContactA.x,
      localContactA.y,
      craterRadius,
      this.config,
    );
    const destroyedB = astB.removePixelsInRadius(
      localContactB.x,
      localContactB.y,
      craterRadius,
      this.config,
    );

    if (astA.size === 0) {
      consumed.add(astA.generationId);
      world.asteroids.remove(astA);
    }
    if (astB.size === 0) {
      consumed.add(astB.generationId);
      world.asteroids.remove(astB);
    }

    return destroyedA + destroyedB;
  }

  private bouncePair(
    astA: Asteroid,
    astB: Asteroid,
    normalAB: Vector2,
    velAlongNormal: number,
    restitution: number,
  ): void {
    if (velAlongNormal >= 0) {
      return;
    }

    const invMassA = 1 / astA.mass;
    const invMassB = 1 / astB.mass;
    const invMassSum = invMassA + invMassB;

    const impulseMag = (-(1 + restitution) * velAlongNormal) / invMassSum;
    const impulse = normalAB.scale(impulseMag);

    astA.velocity = astA.velocity
      .sub(impulse.scale(invMassA))
      .clampLength(this.config.maxSpeed);
    astB.velocity = astB.velocity
      .add(impulse.scale(invMassB))
      .clampLength(this.config.maxSpeed);
  }

  private applyPositionalNudge(
    astA: Asteroid,
    astB: Asteroid,
    normalAB: Vector2,
    totalSeparation: number,
  ): void {
    const invMassA = 1 / astA.mass;
    const invMassB = 1 / astB.mass;
    const invMassSum = invMassA + invMassB;

    const step = normalAB.scale(totalSeparation / invMassSum);
    astA.position = astA.position.sub(step.scale(invMassA));
    astB.position = astB.position.add(step.scale(invMassB));
  }
}
