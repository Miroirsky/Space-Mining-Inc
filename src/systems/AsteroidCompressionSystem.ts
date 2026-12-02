import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { Asteroid, AsteroidState } from '../entities/Asteroid';
import { World } from '../world/World';

/**
 * Radial "Falling Sand" cellular-automaton compaction system (Phase 2: `COMPRESSING`).
 *
 * Rules per iteration:
 * - Every pixel attempts to step 1 cell directly inward toward (0, 0) depending on its sector
 *   (above -> down, below -> up, left -> right, right -> left, 45° -> inward diagonal).
 * - If blocked, it tries the two inward-facing diagonal neighbors, prioritizing the side
 *   closest to the center axis.
 * - Every valid move strictly reduces squared Euclidean distance `x^2 + y^2` to the center,
 *   guaranteeing an organic round compaction and mathematically finite termination.
 * - Uses snapshot reads + destination reservation stamps so no pixel moves twice and no two
 *   pixels ever conflict on the same empty cell during an iteration.
 * - Runs as many deterministic cycles per frame as CPU budget allows without artificial delay,
 *   transitioning to `PHYSICS_ACTIVE` as soon as zero moves remain (`movedCount === 0`).
 */
export class AsteroidCompressionSystem {
  private readonly config: AsteroidConfig;

  private preparedGenerationId: number | null = null;
  private claimedStamps = new Uint32Array(0);
  private currentStamp = 1;

  private movePixelIndices = new Int32Array(0);
  private moveOldGridIndices = new Int32Array(0);
  private moveNewGridIndices = new Int32Array(0);
  private moveDestX = new Int16Array(0);
  private moveDestY = new Int16Array(0);

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
  }

  public update(world: World): void {
    const asteroid = world.asteroid;
    if (!asteroid || asteroid.state !== AsteroidState.COMPRESSING) {
      return;
    }

    this.ensurePrepared(asteroid);

    const budgetMs = Math.max(0.5, this.config.maxCompressionMsPerFrame);
    const startMs = performance.now();

    while (asteroid.state === AsteroidState.COMPRESSING) {
      const movedCount = this.stepOnce(asteroid);
      if (movedCount === 0) {
        asteroid.activatePhysics(this.config);
        break;
      }

      if (performance.now() - startMs >= budgetMs) {
        break;
      }
    }
  }

  /**
   * Runs compression deterministically to completion regardless of frame budget.
   * Useful for deterministic benchmarks and unit tests.
   */
  public compressToCompletion(asteroid: Asteroid): number {
    this.ensurePrepared(asteroid);
    let iterations = 0;

    while (asteroid.state === AsteroidState.COMPRESSING) {
      const movedCount = this.stepOnce(asteroid);
      if (movedCount === 0) {
        asteroid.activatePhysics(this.config);
        break;
      }
      iterations += 1;
    }

    return iterations;
  }

  /**
   * Executes a single conflict-free deterministic falling-sand iteration across all pixels.
   * @returns Number of pixels that moved during this iteration (`0` means stabilized).
   */
  public stepOnce(asteroid: Asteroid): number {
    this.ensureBuffers(asteroid);

    this.currentStamp = (this.currentStamp + 1) >>> 0;
    if (this.currentStamp === 0) {
      this.claimedStamps.fill(0);
      this.currentStamp = 1;
    }

    const stamp = this.currentStamp;
    const claimed = this.claimedStamps;
    const occupancy = asteroid.getOccupancyBuffer();
    const half = asteroid.gridHalfExtent;
    const side = asteroid.gridSide;
    const pixels = asteroid.settledPixels;
    const pixelCount = pixels.length;

    let moveCount = 0;

    for (let i = 0; i < pixelCount; i++) {
      const px = pixels[i]!;
      const x = px.x;
      const y = px.y;

      if (x === 0 && y === 0) {
        continue;
      }

      const absX = x < 0 ? -x : x;
      const absY = y < 0 ? -y : y;
      const currentDistSq = x * x + y * y;

      let c1x: number;
      let c1y: number;
      let c2x: number;
      let c2y: number;
      let c3x: number;
      let c3y: number;

      if (absY > absX) {
        // Above center (y < 0) moves down (+1); below center (y > 0) moves up (-1).
        const stepY = y < 0 ? 1 : -1;
        c1x = x;
        c1y = y + stepY;

        let firstDiagX: number;
        if (x > 0) {
          firstDiagX = -1;
        } else if (x < 0) {
          firstDiagX = 1;
        } else {
          firstDiagX = (absY & 1) === 0 ? -1 : 1;
        }

        c2x = x + firstDiagX;
        c2y = y + stepY;
        c3x = x - firstDiagX;
        c3y = y + stepY;
      } else if (absX > absY) {
        // Left of center (x < 0) moves right (+1); right of center (x > 0) moves left (-1).
        const stepX = x < 0 ? 1 : -1;
        c1x = x + stepX;
        c1y = y;

        let firstDiagY: number;
        if (y > 0) {
          firstDiagY = -1;
        } else if (y < 0) {
          firstDiagY = 1;
        } else {
          firstDiagY = (absX & 1) === 0 ? -1 : 1;
        }

        c2x = x + stepX;
        c2y = y + firstDiagY;
        c3x = x + stepX;
        c3y = y - firstDiagY;
      } else {
        // Exact 45-degree seam (|x| === |y|): primary step goes diagonally straight toward (0, 0).
        const stepX = x < 0 ? 1 : -1;
        const stepY = y < 0 ? 1 : -1;
        c1x = x + stepX;
        c1y = y + stepY;

        if ((absX & 1) === 0) {
          c2x = x + stepX;
          c2y = y;
          c3x = x;
          c3y = y + stepY;
        } else {
          c2x = x;
          c2y = y + stepY;
          c3x = x + stepX;
          c3y = y;
        }
      }

      // Evaluate the 3 ordered candidates; accept the first unoccupied, unclaimed cell closer to (0, 0).
      let chosenX = 0;
      let chosenY = 0;
      let chosenDestIndex = -1;

      if (c1x * c1x + c1y * c1y < currentDistSq) {
        const idx1 = (c1y + half) * side + (c1x + half);
        if (occupancy[idx1] === 0 && claimed[idx1] !== stamp) {
          chosenX = c1x;
          chosenY = c1y;
          chosenDestIndex = idx1;
        }
      }

      if (chosenDestIndex === -1 && c2x * c2x + c2y * c2y < currentDistSq) {
        const idx2 = (c2y + half) * side + (c2x + half);
        if (occupancy[idx2] === 0 && claimed[idx2] !== stamp) {
          chosenX = c2x;
          chosenY = c2y;
          chosenDestIndex = idx2;
        }
      }

      if (chosenDestIndex === -1 && c3x * c3x + c3y * c3y < currentDistSq) {
        const idx3 = (c3y + half) * side + (c3x + half);
        if (occupancy[idx3] === 0 && claimed[idx3] !== stamp) {
          chosenX = c3x;
          chosenY = c3y;
          chosenDestIndex = idx3;
        }
      }

      if (chosenDestIndex !== -1) {
        claimed[chosenDestIndex] = stamp;
        this.movePixelIndices[moveCount] = i;
        this.moveOldGridIndices[moveCount] = (y + half) * side + (x + half);
        this.moveNewGridIndices[moveCount] = chosenDestIndex;
        this.moveDestX[moveCount] = chosenX;
        this.moveDestY[moveCount] = chosenY;
        moveCount += 1;
      }
    }

    if (moveCount > 0) {
      for (let m = 0; m < moveCount; m++) {
        occupancy[this.moveOldGridIndices[m]!] = 0;
      }
      for (let m = 0; m < moveCount; m++) {
        occupancy[this.moveNewGridIndices[m]!] = 1;
        const px = pixels[this.movePixelIndices[m]!]!;
        px.x = this.moveDestX[m]!;
        px.y = this.moveDestY[m]!;
      }
      asteroid.pixelLayoutRevision += 1;
    }

    return moveCount;
  }

  private ensurePrepared(asteroid: Asteroid): void {
    if (this.preparedGenerationId === asteroid.generationId) {
      return;
    }

    // Deterministic inner-to-outer ordering so core-adjacent pixels always claim inner gaps first.
    asteroid.settledPixels.sort((a, b) => {
      const distDiff = a.x * a.x + a.y * a.y - (b.x * b.x + b.y * b.y);
      if (distDiff !== 0) {
        return distDiff;
      }
      if (a.y !== b.y) {
        return a.y - b.y;
      }
      return a.x - b.x;
    });

    this.ensureBuffers(asteroid);
    this.preparedGenerationId = asteroid.generationId;
  }

  private ensureBuffers(asteroid: Asteroid): void {
    const gridLength = asteroid.gridSide * asteroid.gridSide;
    if (this.claimedStamps.length < gridLength) {
      this.claimedStamps = new Uint32Array(gridLength);
      this.currentStamp = 1;
    }

    const pixelCapacity = Math.max(1, asteroid.settledPixels.length);
    if (this.movePixelIndices.length < pixelCapacity) {
      this.movePixelIndices = new Int32Array(pixelCapacity);
      this.moveOldGridIndices = new Int32Array(pixelCapacity);
      this.moveNewGridIndices = new Int32Array(pixelCapacity);
      this.moveDestX = new Int16Array(pixelCapacity);
      this.moveDestY = new Int16Array(pixelCapacity);
    }
  }
}
