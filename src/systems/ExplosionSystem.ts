import { ExplosionValues, type ExplosionConfig } from '../Value/Explosions';
import { Vector2 } from '../utils/Vector2';

export type ExplosionParticleKind = 'flash' | 'spark' | 'debris';

export interface ExplosionParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  elapsed: number;
  readonly duration: number;
  /** Crisp integer pixel block dimension (1, 2, or 3 virtual pixels). */
  pixelSize: number;
  readonly initialSize: number;
  readonly kind: ExplosionParticleKind;
  color: number;
  readonly baseColor: number;
  alpha: number;
}

/**
 * Pure simulation system managing pixel-art impact explosions and scattered rocky fragments.
 *
 * Scales particle count, burst speed, and debris fragment size directly with impact power,
 * updating positions and stepped pixel-art fade-outs via `deltaTime` without PixiJS coupling.
 */
export class ExplosionSystem {
  private readonly config: ExplosionConfig;
  private readonly random: () => number;
  private readonly particles: ExplosionParticle[] = [];

  constructor(
    config: ExplosionConfig = ExplosionValues,
    random: () => number = Math.random,
  ) {
    this.config = config;
    this.random = random;
  }

  public getParticles(): readonly ExplosionParticle[] {
    return this.particles;
  }

  public get activeParticleCount(): number {
    return this.particles.length;
  }

  /**
   * Triggers a pixel-art explosion centered on `worldPoint`, oriented around `normal`
   * and scaled proportionally to `impactSpeed / referenceMaxSpeed`.
   *
   * @returns Number of pixel particles spawned for this explosion.
   */
  public spawnImpactExplosion(
    worldPoint: Vector2,
    normal: Vector2,
    impactSpeed: number,
    referenceMaxSpeed = 150,
  ): number {
    if (impactSpeed <= 0) {
      return 0;
    }

    const safeRef = Math.max(1, referenceMaxSpeed);
    const intensity = Math.max(0.12, Math.min(1.4, impactSpeed / safeRef));
    const normalized = Math.min(1, intensity);

    const targetCount = Math.round(
      this.config.minParticles +
        (this.config.maxParticles - this.config.minParticles) * normalized,
    );

    const availableSlots = Math.max(
      0,
      this.config.maxActiveParticles - this.particles.length,
    );
    const spawnCount = Math.min(targetCount, availableSlots);
    if (spawnCount <= 0) {
      return 0;
    }

    const baseAngle =
      normal.lengthSquared() > 1e-6 ? normal.angle() : this.random() * Math.PI * 2;

    // 1. Core bright pixel-art shock flash blocks right at the point of impact.
    const flashCount = Math.min(
      spawnCount,
      Math.max(2, Math.round(2 + normalized * 5)),
    );
    for (let i = 0; i < flashCount; i++) {
      const jitterAngle = this.random() * Math.PI * 2;
      const jitterDist = this.random() * (1 + normalized * 2);
      const speed = (12 + this.random() * 35) * intensity;
      const flashColor = this.config.sparkColors[0] ?? 0xf8fafc;
      const initialSize = normalized > 0.55 && i === 0 ? 3 : 2;

      this.particles.push({
        x: worldPoint.x + Math.cos(jitterAngle) * jitterDist,
        y: worldPoint.y + Math.sin(jitterAngle) * jitterDist,
        vx: Math.cos(jitterAngle) * speed,
        vy: Math.sin(jitterAngle) * speed,
        elapsed: 0,
        duration: 0.07 + this.random() * 0.06,
        pixelSize: initialSize,
        initialSize,
        kind: 'flash',
        color: flashColor,
        baseColor: flashColor,
        alpha: 1,
      });
    }

    // 2. High-energy luminous sparks + rocky pixel fragments dispersing outward.
    const remaining = spawnCount - flashCount;
    for (let i = 0; i < remaining; i++) {
      const isDebris = i % 3 === 0;
      // Bias spray into a wide cone around impact normal, plus radial scatter.
      const spread = isDebris ? Math.PI * 1.15 : Math.PI * 1.45;
      const angle = baseAngle + (this.random() - 0.5) * spread;

      const speedMin = this.config.minParticleSpeed * (0.55 + 0.45 * intensity);
      const speedMax = this.config.maxParticleSpeed * (0.35 + 0.65 * intensity);
      const rawSpeed = speedMin + this.random() * (speedMax - speedMin);
      const speed = isDebris ? rawSpeed * 0.68 : rawSpeed;

      const duration =
        this.config.minLifetime +
        this.random() *
          (this.config.maxLifetime - this.config.minLifetime) *
          (0.65 + 0.45 * normalized);

      let initialSize = 1;
      if (isDebris) {
        initialSize =
          normalized > 0.7 && this.random() < 0.35
            ? 3
            : this.random() < 0.7
              ? 2
              : 1;
      } else if (normalized > 0.45 && this.random() < 0.35) {
        initialSize = 2;
      }

      const baseColor = isDebris
        ? this.pickFrom(this.config.debrisColors, 0x64748b)
        : this.pickFrom(this.config.sparkColors, 0x22d3ee);

      this.particles.push({
        x: worldPoint.x,
        y: worldPoint.y,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        elapsed: 0,
        duration,
        pixelSize: initialSize,
        initialSize,
        kind: isDebris ? 'debris' : 'spark',
        color: isDebris ? baseColor : (this.config.sparkColors[0] ?? baseColor),
        baseColor,
        alpha: 1,
      });
    }

    return spawnCount;
  }

  public update(dt: number): void {
    if (dt <= 0 || this.particles.length === 0) {
      return;
    }

    const dragFactor = Math.exp(-this.config.particleDrag * dt);
    const sparkPalette = this.config.sparkColors;

    let writeIndex = 0;
    for (let i = 0; i < this.particles.length; i++) {
      const p = this.particles[i]!;
      p.elapsed += dt;

      if (p.elapsed >= p.duration) {
        continue;
      }

      const progress = p.elapsed / p.duration;

      // Rapid initial expansion decelerating smoothly via exponential drag.
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= dragFactor;
      p.vy *= dragFactor;

      // Color cooling curve for plasma sparks (white-cyan -> cyan -> hot amber).
      if (p.kind === 'spark' && sparkPalette.length >= 4) {
        const paletteIdx = Math.min(
          sparkPalette.length - 1,
          Math.floor(progress * sparkPalette.length),
        );
        p.color = sparkPalette[paletteIdx] ?? p.baseColor;
      }

      // Shrink larger fragments near the end of their life and step alpha cleanly.
      if (progress > 0.7 && p.initialSize > 1) {
        p.pixelSize = Math.max(1, p.initialSize - 1);
      }

      // Quantized 4-step retro pixel-art fade-out (no muddy smooth alpha).
      if (progress < 0.45) {
        p.alpha = 1;
      } else if (progress < 0.7) {
        p.alpha = 0.75;
      } else if (progress < 0.88) {
        p.alpha = 0.45;
      } else {
        p.alpha = 0.22;
      }

      this.particles[writeIndex] = p;
      writeIndex += 1;
    }

    this.particles.length = writeIndex;
  }

  public clear(): void {
    this.particles.length = 0;
  }

  private pickFrom(palette: readonly number[], fallback: number): number {
    if (palette.length === 0) {
      return fallback;
    }
    const idx = Math.min(
      palette.length - 1,
      Math.floor(this.random() * palette.length),
    );
    return palette[idx] ?? fallback;
  }
}
