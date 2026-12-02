import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { World } from '../world/World';

interface TargetCell {
  readonly x: number;
  readonly y: number;
  readonly potential: number;
  readonly distSq: number;
  readonly angle: number;
}

interface CompactionPlan {
  readonly targetX: Int16Array;
  readonly targetY: Int16Array;
}

/**
 * Natural Harmonic Potential Compaction System (Phase 2: `COMPRESSING`).
 *
 * Replaces axis-aligned 4-quadrant Falling Sand (which produced square/octagonal facets)
 * with an isotropic Euclidean radial potential modulated by multi-frequency angular
 * harmonics unique to each asteroid:
 *   Phi(x, y) = sqrt(x^2 + y^2) / (1 + delta(theta))
 *
 * Key properties:
 * - Produces globally round silhouettes with subtle, natural rocky bumps and shallow
 *   craters (avoiding both square/angular shapes and sterile geometric circles).
 * - Maps existing `SettledPixel` instances 1-to-1 onto target cells by angular sector
 *   and radial depth, preserving 100% of pixels, colors, and future mineral veins.
 * - Scales cleanly to any asteroid size (`1` to `50,000+` pixels) and runs concurrently
 *   across multiple asteroids within a bounded CPU frame budget.
 */
export class AsteroidCompressionSystem {
  private readonly config: AsteroidConfig;
  private readonly plans = new WeakMap<Asteroid, CompactionPlan>();

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
  }

  public update(world: World): void {
    const asteroids = world.asteroids.getAll();
    let hasCompressing = false;

    for (let i = 0; i < asteroids.length; i++) {
      const ast = asteroids[i]!;
      if (ast.active && ast.state === AsteroidState.COMPRESSING) {
        this.ensurePlan(ast);
        hasCompressing = true;
      }
    }

    if (!hasCompressing) {
      return;
    }

    const budgetMs = Math.max(0.5, this.config.maxCompressionMsPerFrame);
    const startMs = performance.now();

    let anyStillCompressing = true;
    while (anyStillCompressing) {
      anyStillCompressing = false;

      for (let i = 0; i < asteroids.length; i++) {
        const asteroid = asteroids[i]!;
        if (!asteroid.active || asteroid.state !== AsteroidState.COMPRESSING) {
          continue;
        }

        const movedCount = this.stepOnce(asteroid);
        if (movedCount === 0) {
          this.plans.delete(asteroid);
          asteroid.activatePhysics(this.config);
        } else {
          anyStillCompressing = true;
        }
      }

      if (!anyStillCompressing || performance.now() - startMs >= budgetMs) {
        break;
      }
    }
  }

  /**
   * Runs compaction deterministically to completion regardless of frame budget.
   */
  public compressToCompletion(asteroid: Asteroid): number {
    this.ensurePlan(asteroid);
    let iterations = 0;

    while (asteroid.state === AsteroidState.COMPRESSING) {
      const movedCount = this.stepOnce(asteroid);
      if (movedCount === 0) {
        this.plans.delete(asteroid);
        asteroid.activatePhysics(this.config);
        break;
      }
      iterations += 1;
    }

    return iterations;
  }

  /**
   * Advances all pixels one smooth inward convergence step toward their assigned
   * natural equipotential cells.
   *
   * @returns Number of pixels that moved during this step (`0` when fully compacted).
   */
  public stepOnce(asteroid: Asteroid): number {
    const pixels = asteroid.settledPixels;
    const count = pixels.length;
    if (count <= 1) {
      if (count === 1) {
        const only = pixels[0]!;
        if (only.x !== 0 || only.y !== 0) {
          const occupancy = asteroid.getOccupancyBuffer();
          occupancy.fill(0);
          only.x = 0;
          only.y = 0;
          occupancy[asteroid.toGridIndex(0, 0)] = 1;
          asteroid.pixelLayoutRevision += 1;
          return 1;
        }
      }
      return 0;
    }

    const plan = this.ensurePlan(asteroid);
    const { targetX, targetY } = plan;

    let movedCount = 0;

    for (let i = 0; i < count; i++) {
      const px = pixels[i]!;
      const tx = targetX[i]!;
      const ty = targetY[i]!;

      const dx = tx - px.x;
      const dy = ty - px.y;

      if (dx === 0 && dy === 0) {
        continue;
      }

      // Smoothly close ~45% of remaining distance (minimum 1 pixel per axis) for natural coalescence.
      const stepX =
        Math.abs(dx) <= 2
          ? dx
          : Math.sign(dx) * Math.max(1, Math.round(Math.abs(dx) * 0.45));
      const stepY =
        Math.abs(dy) <= 2
          ? dy
          : Math.sign(dy) * Math.max(1, Math.round(Math.abs(dy) * 0.45));

      px.x += stepX;
      px.y += stepY;
      movedCount += 1;
    }

    if (movedCount > 0) {
      const occupancy = asteroid.getOccupancyBuffer();
      occupancy.fill(0);
      const half = asteroid.gridHalfExtent;
      const side = asteroid.gridSide;

      for (let i = 0; i < count; i++) {
        const px = pixels[i]!;
        occupancy[(px.y + half) * side + (px.x + half)] = 1;
      }

      asteroid.pixelLayoutRevision += 1;
    }

    return movedCount;
  }

  /**
   * Computes the `N` lowest-potential organic lattice cells around (0, 0) and pairs
   * existing `SettledPixel` objects 1-to-1 preserving angular sector and radial depth.
   */
  private ensurePlan(asteroid: Asteroid): CompactionPlan {
    const existing = this.plans.get(asteroid);
    if (
      existing &&
      asteroid.compressionPrepared &&
      existing.targetX.length === asteroid.settledPixels.length
    ) {
      return existing;
    }

    const pixels = asteroid.settledPixels;
    const count = pixels.length;

    if (count === 0) {
      const emptyPlan: CompactionPlan = {
        targetX: new Int16Array(0),
        targetY: new Int16Array(0),
      };
      this.plans.set(asteroid, emptyPlan);
      asteroid.compressionPrepared = true;
      return emptyPlan;
    }

    // 1. Deterministic harmonic phases seeded from `asteroid.generationId`.
    let rng = ((asteroid.generationId * 2654435761) ^ 0x9e3779b9) >>> 0;
    const nextPhase = (): number => {
      rng = (rng * 1664525 + 1013904223) >>> 0;
      return (rng / 0x100000000) * Math.PI * 2;
    };

    const p2 = nextPhase();
    const p3 = nextPhase();
    const p5 = nextPhase();
    const p7 = nextPhase();
    const p11 = nextPhase();
    const grainSeed = (rng ^ 0x85ebca6b) >>> 0;

    // 2. Scan candidate disk large enough to enclose `count` pixels with +35% margin.
    const idealRadius = Math.sqrt(count / Math.PI);
    const scanRadius = Math.max(3, Math.ceil(idealRadius * 1.35) + 3);
    const scanRadiusSq = scanRadius * scanRadius;

    asteroid.ensureGridExtent(scanRadius + 4);

    const candidates: TargetCell[] = [];
    for (let gy = -scanRadius; gy <= scanRadius; gy++) {
      for (let gx = -scanRadius; gx <= scanRadius; gx++) {
        const distSq = gx * gx + gy * gy;
        if (distSq > scanRadiusSq) {
          continue;
        }

        let potential = 0;
        let angle = 0;

        if (distSq > 0) {
          const r = Math.sqrt(distSq);
          angle = Math.atan2(gy, gx);

          // Multi-frequency angular harmonics: gentle ovoid + 3/5/7/11-lobe rocky undulations.
          const harmonicDelta =
            0.052 * Math.cos(2 * angle + p2) +
            0.042 * Math.cos(3 * angle + p3) +
            0.028 * Math.cos(5 * angle + p5) +
            0.018 * Math.cos(7 * angle + p7) +
            0.011 * Math.cos(11 * angle + p11);

          // Subtle pixel-level rocky surface roughness (+/- 1.2%) to avoid smooth geometric arcs.
          const cellHash =
            (((gx * 73856093) ^ (gy * 19349663) ^ grainSeed) >>> 0) & 0xff;
          const microGrain = (cellHash / 255) * 0.024 - 0.012;

          potential = r / (1 + harmonicDelta + microGrain);
        }

        candidates.push({ x: gx, y: gy, potential, distSq, angle });
      }
    }

    candidates.sort((a, b) => {
      if (a.potential !== b.potential) {
        return a.potential - b.potential;
      }
      if (a.distSq !== b.distSq) {
        return a.distSq - b.distSq;
      }
      if (a.y !== b.y) {
        return a.y - b.y;
      }
      return a.x - b.x;
    });

    const chosenCells = candidates.slice(0, count);

    // 3. Sort both existing pixels and target cells by angular sector, then radial depth,
    //    so every pixel (and its color / mineral vein) stays in its natural quadrant & depth.
    let sumX = 0;
    let sumY = 0;
    for (let i = 0; i < count; i++) {
      sumX += pixels[i]!.x;
      sumY += pixels[i]!.y;
    }
    const centerX = sumX / count;
    const centerY = sumY / count;

    pixels.sort((a, b) => {
      const angA = Math.atan2(a.y - centerY, a.x - centerX);
      const angB = Math.atan2(b.y - centerY, b.x - centerX);
      if (angA !== angB) {
        return angA - angB;
      }
      const dA =
        (a.x - centerX) * (a.x - centerX) + (a.y - centerY) * (a.y - centerY);
      const dB =
        (b.x - centerX) * (b.x - centerX) + (b.y - centerY) * (b.y - centerY);
      return dA - dB;
    });

    chosenCells.sort((a, b) => {
      if (a.angle !== b.angle) {
        return a.angle - b.angle;
      }
      return a.distSq - b.distSq;
    });

    const sliceSize = Math.max(1, Math.round(Math.sqrt(count)));
    for (let start = 0; start < count; start += sliceSize) {
      const end = Math.min(count, start + sliceSize);

      const pixelSlice = pixels.slice(start, end);
      pixelSlice.sort((a, b) => {
        const dA =
          (a.x - centerX) * (a.x - centerX) +
          (a.y - centerY) * (a.y - centerY);
        const dB =
          (b.x - centerX) * (b.x - centerX) +
          (b.y - centerY) * (b.y - centerY);
        return dA - dB;
      });

      const cellSlice = chosenCells.slice(start, end);
      cellSlice.sort((a, b) => a.distSq - b.distSq);

      for (let k = 0; k < pixelSlice.length; k++) {
        pixels[start + k] = pixelSlice[k]!;
        chosenCells[start + k] = cellSlice[k]!;
      }
    }

    const targetX = new Int16Array(count);
    const targetY = new Int16Array(count);
    for (let i = 0; i < count; i++) {
      const cell = chosenCells[i]!;
      targetX[i] = cell.x;
      targetY[i] = cell.y;
    }

    const plan: CompactionPlan = { targetX, targetY };
    this.plans.set(asteroid, plan);
    asteroid.compressionPrepared = true;
    return plan;
  }
}
