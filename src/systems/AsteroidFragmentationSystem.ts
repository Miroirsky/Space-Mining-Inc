import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import {
  Asteroid,
  AsteroidState,
  type SettledPixel,
} from '../entities/Asteroid';
import { Vector2 } from '../utils/Vector2';
import { World } from '../world/World';
import type { CollisionImpact } from './CollisionSystem';

const SPLIT_MERGE_IMMUNITY_SECONDS = 1.2;

/**
 * Splits a `PHYSICS_ACTIVE` asteroid into two independent `PHYSICS_ACTIVE` fragments.
 *
 * Triggered either when pixel removal topologically disconnects an asteroid into islands,
 * when cumulative impact damage crosses `fragmentationDamageRatio` on a strong hit,
 * or explicitly via `splitAsteroid(...)`.
 *
 * Strictly preserves 100% of existing pixels (`fragmentA.size + fragmentB.size === parent.size`)
 * and their internal relative arrangement without duplicating or losing any pixel.
 */
export class AsteroidFragmentationSystem {
  private readonly config: AsteroidConfig;

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
  }

  /**
   * Evaluates whether a newly damaged asteroid should cleave into two independent fragments.
   */
  public evaluateAfterImpact(
    world: World,
    impact: CollisionImpact,
  ): readonly [Asteroid, Asteroid] | null {
    const asteroid = impact.asteroid;
    if (
      !asteroid.active ||
      asteroid.state !== AsteroidState.PHYSICS_ACTIVE ||
      asteroid.size < 2
    ) {
      return null;
    }

    // 1. Always split if pixel destruction physically severed the asteroid into >= 2 islands.
    const components = this.findConnectedComponents(asteroid);
    if (components.length >= 2) {
      return this.buildTwoFragmentsFromGroups(
        world,
        asteroid,
        components[0]!,
        this.flattenRemainingComponents(components),
      );
    }

    // 2. Otherwise check damage-ratio cleavage on sufficiently large, damaged asteroids.
    if (
      !asteroid.canAutoFragment ||
      asteroid.size < this.config.minPixelsToFragment ||
      impact.relativeImpactSpeed < this.config.minImpactSpeedToFragment
    ) {
      return null;
    }

    const baseSize = Math.max(asteroid.size, asteroid.initialSolidifiedSize);
    const damageRatio = (baseSize - asteroid.size) / Math.max(1, baseSize);
    if (damageRatio < this.config.fragmentationDamageRatio) {
      return null;
    }

    return this.splitAsteroid(world, asteroid, impact.relativeVelocity);
  }

  /**
   * Splits `asteroid` into two independent `PHYSICS_ACTIVE` asteroids in `world`,
   * preserving every pixel and conserving linear momentum.
   */
  public splitAsteroid(
    world: World,
    asteroid: Asteroid,
    cleaveLineDirection?: Vector2,
  ): readonly [Asteroid, Asteroid] | null {
    if (
      !asteroid.active ||
      asteroid.state !== AsteroidState.PHYSICS_ACTIVE ||
      asteroid.size < 2
    ) {
      return null;
    }

    const components = this.findConnectedComponents(asteroid);
    if (components.length >= 2) {
      return this.buildTwoFragmentsFromGroups(
        world,
        asteroid,
        components[0]!,
        this.flattenRemainingComponents(components),
      );
    }

    const { groupA, groupB } = this.partitionPixelsAcrossCleavage(
      asteroid.settledPixels,
      cleaveLineDirection,
    );

    if (groupA.length === 0 || groupB.length === 0) {
      return null;
    }

    return this.buildTwoFragmentsFromGroups(world, asteroid, groupA, groupB);
  }

  private buildTwoFragmentsFromGroups(
    world: World,
    parent: Asteroid,
    groupA: readonly SettledPixel[],
    groupB: readonly SettledPixel[],
  ): readonly [Asteroid, Asteroid] {
    const centroidA = this.computeIntegerCentroid(groupA);
    const centroidB = this.computeIntegerCentroid(groupB);

    const rawDelta = new Vector2(
      centroidA.x - centroidB.x,
      centroidA.y - centroidB.y,
    );
    const sepAxis =
      rawDelta.lengthSquared() > 1e-6 ? rawDelta.normalize() : new Vector2(1, 0);

    const offsetVec = sepAxis.scale(this.config.fragmentSeparationOffset);

    const posA = parent.position
      .add(new Vector2(centroidA.x, centroidA.y))
      .add(offsetVec);
    const posB = parent.position
      .add(new Vector2(centroidB.x, centroidB.y))
      .sub(offsetVec);

    const fragA = new Asteroid(
      world.asteroids.allocateId(),
      groupA.length,
      posA,
      this.config,
    );
    const fragB = new Asteroid(
      world.asteroids.allocateId(),
      groupB.length,
      posB,
      this.config,
    );

    for (let i = 0; i < groupA.length; i++) {
      const px = groupA[i]!;
      fragA.addSettledPixel(
        px.x - centroidA.x,
        px.y - centroidA.y,
        px.color,
        px.mineral,
      );
    }

    for (let i = 0; i < groupB.length; i++) {
      const px = groupB[i]!;
      fragB.addSettledPixel(
        px.x - centroidB.x,
        px.y - centroidB.y,
        px.color,
        px.mineral,
      );
    }

    fragA.activatePhysics(this.config);
    fragB.activatePhysics(this.config);

    // Prevent endless rapid micro-splitting unless a fragment is still large enough.
    fragA.canAutoFragment = fragA.size >= this.config.minPixelsToFragment * 2;
    fragB.canAutoFragment = fragB.size >= this.config.minPixelsToFragment * 2;
    fragA.mergeImmunityTimer = SPLIT_MERGE_IMMUNITY_SECONDS;
    fragB.mergeImmunityTimer = SPLIT_MERGE_IMMUNITY_SECONDS;

    // Momentum-conserving divergence velocities around parent velocity.
    const totalMass = fragA.mass + fragB.mass;
    const sepSpeed = this.config.fragmentSeparationSpeed;

    fragA.velocity = parent.velocity
      .add(sepAxis.scale(sepSpeed * (fragB.mass / totalMass)))
      .clampLength(this.config.maxSpeed);
    fragB.velocity = parent.velocity
      .sub(sepAxis.scale(sepSpeed * (fragA.mass / totalMass)))
      .clampLength(this.config.maxSpeed);

    parent.active = false;
    world.asteroids.remove(parent);
    world.asteroids.add(fragA);
    world.asteroids.add(fragB);

    return [fragA, fragB];
  }

  private partitionPixelsAcrossCleavage(
    pixels: readonly SettledPixel[],
    cleaveLineDirection?: Vector2,
  ): { groupA: SettledPixel[]; groupB: SettledPixel[] } {
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < pixels.length; i++) {
      sumX += pixels[i]!.x;
      sumY += pixels[i]!.y;
    }
    const meanX = sumX / pixels.length;
    const meanY = sumY / pixels.length;

    let normal: Vector2;
    if (cleaveLineDirection && cleaveLineDirection.lengthSquared() > 1e-6) {
      const dir = cleaveLineDirection.normalize();
      normal = new Vector2(-dir.y, dir.x);
    } else {
      // Split across the asteroid's principal elongation axis.
      let cxx = 0;
      let cxy = 0;
      let cyy = 0;
      for (let i = 0; i < pixels.length; i++) {
        const dx = pixels[i]!.x - meanX;
        const dy = pixels[i]!.y - meanY;
        cxx += dx * dx;
        cxy += dx * dy;
        cyy += dy * dy;
      }
      const principalAngle = 0.5 * Math.atan2(2 * cxy, cxx - cyy);
      normal = Vector2.fromAngle(principalAngle);
    }

    const groupA: SettledPixel[] = [];
    const groupB: SettledPixel[] = [];

    for (let i = 0; i < pixels.length; i++) {
      const px = pixels[i]!;
      const dx = px.x - meanX;
      const dy = px.y - meanY;
      const proj = dx * normal.x + dy * normal.y;

      if (proj > 1e-6) {
        groupA.push(px);
      } else if (proj < -1e-6) {
        groupB.push(px);
      } else {
        const tangentProj = -dx * normal.y + dy * normal.x;
        if (tangentProj >= 0) {
          groupA.push(px);
        } else {
          groupB.push(px);
        }
      }
    }

    // Guarantee both groups are non-empty even in degenerate 2-pixel cases.
    if (groupA.length === 0 && groupB.length >= 2) {
      groupA.push(groupB.pop()!);
    } else if (groupB.length === 0 && groupA.length >= 2) {
      groupB.push(groupA.pop()!);
    }

    return { groupA, groupB };
  }

  /**
   * Finds 8-connected components of settled pixels, sorted largest-first.
   */
  private findConnectedComponents(asteroid: Asteroid): SettledPixel[][] {
    const pixels = asteroid.settledPixels;
    if (pixels.length === 0) {
      return [];
    }

    const side = asteroid.gridSide;
    const half = asteroid.gridHalfExtent;
    const pixelIndexAtGrid = new Int32Array(side * side).fill(-1);

    for (let i = 0; i < pixels.length; i++) {
      const px = pixels[i]!;
      pixelIndexAtGrid[(px.y + half) * side + (px.x + half)] = i;
    }

    const visited = new Uint8Array(pixels.length);
    const queue = new Int32Array(pixels.length);
    const components: SettledPixel[][] = [];

    for (let start = 0; start < pixels.length; start++) {
      if (visited[start] === 1) {
        continue;
      }

      const component: SettledPixel[] = [];
      let head = 0;
      let tail = 0;
      visited[start] = 1;
      queue[tail++] = start;

      while (head < tail) {
        const currentIdx = queue[head++]!;
        const currentPx = pixels[currentIdx]!;
        component.push(currentPx);

        for (let dy = -1; dy <= 1; dy++) {
          const ny = currentPx.y + dy;
          if (ny < -half || ny > half) {
            continue;
          }
          const rowBase = (ny + half) * side;
          for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) {
              continue;
            }
            const nx = currentPx.x + dx;
            if (nx < -half || nx > half) {
              continue;
            }
            const neighborIdx = pixelIndexAtGrid[rowBase + nx + half]!;
            if (neighborIdx !== -1 && visited[neighborIdx] === 0) {
              visited[neighborIdx] = 1;
              queue[tail++] = neighborIdx;
            }
          }
        }
      }

      components.push(component);
    }

    if (components.length > 1) {
      components.sort((a, b) => b.length - a.length);
    }

    return components;
  }

  private flattenRemainingComponents(
    components: readonly SettledPixel[][],
  ): SettledPixel[] {
    const combined: SettledPixel[] = [];
    for (let c = 1; c < components.length; c++) {
      const comp = components[c]!;
      for (let i = 0; i < comp.length; i++) {
        combined.push(comp[i]!);
      }
    }
    return combined;
  }

  private computeIntegerCentroid(pixels: readonly SettledPixel[]): {
    x: number;
    y: number;
  } {
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < pixels.length; i++) {
      sumX += pixels[i]!.x;
      sumY += pixels[i]!.y;
    }
    return {
      x: Math.round(sumX / pixels.length),
      y: Math.round(sumY / pixels.length),
    };
  }
}
