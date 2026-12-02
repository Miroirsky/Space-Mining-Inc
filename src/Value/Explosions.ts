/**
 * Centralized configuration for pixel-art impact explosions and debris fragments.
 */
export interface ExplosionConfig {
  /** Minimum number of pixel particles spawned on a light impact. */
  readonly minParticles: number;
  /** Maximum number of pixel particles spawned on a full-power impact. */
  readonly maxParticles: number;
  /** Minimum initial burst speed (world pixels/s) of pixel sparks. */
  readonly minParticleSpeed: number;
  /** Maximum initial burst speed (world pixels/s) of pixel sparks at full intensity. */
  readonly maxParticleSpeed: number;
  /** Exponential velocity drag (1/s) creating rapid expansion followed by crisp space hang-time. */
  readonly particleDrag: number;
  /** Minimum particle lifetime in seconds. */
  readonly minLifetime: number;
  /** Maximum particle lifetime in seconds. */
  readonly maxLifetime: number;
  /** Hard cap on active explosion particles across the world to guarantee constant high FPS. */
  readonly maxActiveParticles: number;
  /** Bright pixel-art spark palette (core flash -> cyan plasma -> hot amber). */
  readonly sparkColors: readonly number[];
  /** Rocky pixel-art debris fragment palette ejected from the crater. */
  readonly debrisColors: readonly number[];
}

export const ExplosionValues: ExplosionConfig = {
  minParticles: 10,
  maxParticles: 56,
  minParticleSpeed: 32,
  maxParticleSpeed: 195,
  particleDrag: 5.2,
  minLifetime: 0.16,
  maxLifetime: 0.46,
  maxActiveParticles: 600,
  sparkColors: [
    0xf8fafc,
    0xa5f3fc,
    0x22d3ee,
    0x38bdf8,
    0xfbbf24,
    0xf97316,
  ],
  debrisColors: [
    0x94a3b8,
    0x64748b,
    0x475569,
    0x334155,
  ],
};
