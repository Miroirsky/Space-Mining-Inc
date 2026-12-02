/**
 * Centralized configuration values for procedural pixel-by-pixel asteroids.
 * Adjust `size`, `pxPerSecond`, or `pixelTravelTime` directly here without touching the algorithm.
 */
export interface AsteroidConfig {
  /** Reference diameter of the asteroid in pixels (stops growing once outer diameter reaches `size`). */
  readonly size: number;
  /** Number of new pixels spawned per second during continuous generation. */
  readonly pxPerSecond: number;
  /** Duration in seconds for a newly spawned pixel to travel from its spawn point to the center. */
  readonly pixelTravelTime: number;
  /** Pixel-art rocky color shades assigned to individual asteroid pixels. */
  readonly colors: readonly number[];
}

export const AsteroidValues: AsteroidConfig = {
  size: 50,
  pxPerSecond: 500,
  pixelTravelTime: 0.5,
  colors: [
    0x1b2638,
    0x24344d,
    0x334155,
    0x3f526b,
    0x475569,
    0x5b6e87,
  ],
};
