/**
 * Centralized configuration values for procedural pixel-by-pixel asteroids,
 * radial sand compression, space physics, impact destruction, fragmentation,
 * and inter-asteroid collisions (fusion & mutual destruction).
 */
export interface AsteroidConfig {
  /** Number of pixels generated to build an asteroid (1 pixel = 1 unit of asteroid size = 1 Stone). */
  readonly pixelCount: number;
  /** Number of new pixels spawned per second during continuous generation. */
  readonly pxPerSecond: number;
  /** Duration in seconds for a newly spawned pixel to travel from its spawn point to the center. */
  readonly pixelTravelTime: number;
  /** Mass contributed by each remaining pixel once physics activates. */
  readonly massPerPixel: number;
  /** Minimum total mass of a solidified asteroid while at least 1 pixel remains. */
  readonly minMass: number;
  /** Safety speed cap (world pixels/s) preventing excessive velocities on extreme impacts. */
  readonly maxSpeed: number;
  /** Coefficient of restitution [0, 1] during ship-asteroid collisions. */
  readonly restitution: number;
  /** Minimum relative normal impact speed (px/s) required to break pixels on ship collision. */
  readonly minImpactSpeed: number;
  /** Relative normal impact speed (px/s) reaching maximum crater size (at ship destructionPower = 1). */
  readonly referenceMaxImpactSpeed: number;
  /** Minimum destruction crater radius (in pixels) on a low-speed impact. */
  readonly minDestructionRadius: number;
  /** Maximum destruction crater radius (in pixels) on a high-speed impact. */
  readonly maxDestructionRadius: number;
  /** Amount of Stone awarded per destroyed asteroid pixel (1 pixel = 1 Stone). */
  readonly stonePerPixel: number;

  /** Minimum remaining pixels required for an asteroid to be eligible to split into two fragments. */
  readonly minPixelsToFragment: number;
  /** Fraction [0, 1] of initial pixels lost before a strong impact cleaves an asteroid in two. */
  readonly fragmentationDamageRatio: number;
  /** Minimum relative impact speed (px/s) required to trigger damage-based cleavage in two. */
  readonly minImpactSpeedToFragment: number;
  /** Positional offset (px) applied to each half so newly split fragments start cleanly separated. */
  readonly fragmentSeparationOffset: number;
  /** Divergence speed (px/s) pushing the two newly split fragments gently apart. */
  readonly fragmentSeparationSpeed: number;

  /** Minimum relative approach speed (px/s) allowing two colliding asteroids to fuse together. */
  readonly interAsteroidMergeMinSpeed: number;
  /** Relative approach speed (px/s) at or above which colliding asteroids violently destroy each other instead of fusing. */
  readonly interAsteroidDestructionSpeed: number;
  /** Relative approach speed (px/s) at which inter-asteroid mutual destruction reaches maximum radius. */
  readonly interAsteroidMaxDestructionSpeed: number;
  /** Multiplier scaling the number/radius of pixels destroyed during violent inter-asteroid collisions. */
  readonly interAsteroidDestructionScale: number;

  /** Distance (world pixels) from screen edges within which the progressive restoring force engages. */
  readonly boundaryMargin: number;
  /** Stiffness of the progressive inward boundary restoring force near viewport edges. */
  readonly boundaryStiffness: number;
  /** Maximum CPU time budget per frame (ms) dedicated to running compression iterations at full speed. */
  readonly maxCompressionMsPerFrame: number;
  /** Pixel-art rocky color shades assigned to individual asteroid pixels. */
  readonly colors: readonly number[];
}

export const AsteroidValues: AsteroidConfig = {
  pixelCount: 2000,
  pxPerSecond: 500,
  pixelTravelTime: 0.5,
  massPerPixel: 0.05,
  minMass: 5,
  maxSpeed: 220,
  restitution: 0.85,
  minImpactSpeed: 10,
  referenceMaxImpactSpeed: 150,
  minDestructionRadius: 1.0,
  maxDestructionRadius: 8.5,
  stonePerPixel: 1,

  minPixelsToFragment: 40,
  fragmentationDamageRatio: 0.3,
  minImpactSpeedToFragment: 65,
  fragmentSeparationOffset: 3.0,
  fragmentSeparationSpeed: 22,

  interAsteroidMergeMinSpeed: 8,
  interAsteroidDestructionSpeed: 55,
  interAsteroidMaxDestructionSpeed: 165,
  interAsteroidDestructionScale: 1.15,

  boundaryMargin: 45,
  boundaryStiffness: 6.5,
  maxCompressionMsPerFrame: 8,
  colors: [
    0x1b2638,
    0x24344d,
    0x334155,
    0x3f526b,
    0x475569,
    0x5b6e87,
  ],
};
