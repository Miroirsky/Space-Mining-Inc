import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';
import { ExplosionValues, type ExplosionConfig } from '../Value/Explosions';
import { ShipValues, type ShipConfig } from '../Value/Ship';
import { UpgradeValues, type UpgradesConfig } from '../Value/Upgrades';

export type { AsteroidConfig, ExplosionConfig, ShipConfig, UpgradesConfig };

/**
 * Centralized configuration for Space Miners Inc.
 * Entity-specific values are sourced from `src/Value/Ship.ts` and `src/Value/Asteroids.ts`.
 */
export interface DisplayConfig {
  /** Reference internal width in virtual pixels used to compute integer scaling. */
  readonly referenceWidth: number;
  /** Reference internal height in virtual pixels used to compute integer scaling. */
  readonly referenceHeight: number;
  /** Minimum integer pixel scale factor. */
  readonly minPixelScale: number;
  /** Maximum integer pixel scale factor. */
  readonly maxPixelScale: number;
  /** Deep space background color (hex). */
  readonly backgroundColor: number;
}

export interface PaletteConfig {
  readonly spaceVoid: number;
  readonly deepNavy: number;
  readonly hullDark: number;
  readonly hullMid: number;
  readonly hullLight: number;
  readonly accentCyan: number;
  readonly accentCyanBright: number;
  readonly thrusterCore: number;
  readonly starDim: number;
  readonly starMid: number;
  readonly starCyan: number;
}

export interface LoopConfig {
  /** Maximum frame delta (seconds) to avoid physics tunneling after tab switches. */
  readonly maxDeltaTime: number;
}

export interface PhysicsConfig {
  /** Universal gravitational constant placeholder for future N-body gravity. */
  readonly gravitationalConstant: number;
  /** Velocity threshold (px/s) below which residual drift snaps cleanly to zero. */
  readonly restVelocityThreshold: number;
}

export interface StarfieldConfig {
  /** Number of background pixel stars per 10,000 virtual square pixels. */
  readonly densityPer10kPixels: number;
  /** Deterministic PRNG seed so the starfield looks cohesive and reproducible. */
  readonly seed: number;
}

export interface GameConfigType {
  readonly display: DisplayConfig;
  readonly palette: PaletteConfig;
  readonly loop: LoopConfig;
  readonly physics: PhysicsConfig;
  readonly ship: ShipConfig;
  readonly asteroids: AsteroidConfig;
  readonly explosions: ExplosionConfig;
  readonly upgrades: UpgradesConfig;
  readonly starfield: StarfieldConfig;
}

export const GameConfig: GameConfigType = {
  display: {
    referenceWidth: 480,
    referenceHeight: 270,
    minPixelScale: 1,
    maxPixelScale: 6,
    backgroundColor: 0x050811,
  },
  palette: {
    spaceVoid: 0x050811,
    deepNavy: 0x0b1528,
    hullDark: 0x132238,
    hullMid: 0x243b5a,
    hullLight: 0x486b94,
    accentCyan: 0x22d3ee,
    accentCyanBright: 0xa5f3fc,
    thrusterCore: 0x67e8f9,
    starDim: 0x1e293b,
    starMid: 0x475569,
    starCyan: 0x155e75,
  },
  loop: {
    maxDeltaTime: 0.1,
  },
  physics: {
    gravitationalConstant: 100,
    restVelocityThreshold: 0.35,
  },
  ship: ShipValues,
  asteroids: AsteroidValues,
  explosions: ExplosionValues,
  upgrades: UpgradeValues,
  starfield: {
    densityPer10kPixels: 9,
    seed: 20261202,
  },
};
