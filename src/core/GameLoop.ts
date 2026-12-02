import { GameConfig, type LoopConfig } from './GameConfig';

export type TickCallback = (deltaTime: number) => void;

/**
 * High-resolution requestAnimationFrame loop delivering clamped `deltaTime` (seconds).
 */
export class GameLoop {
  private readonly onTick: TickCallback;
  private readonly config: LoopConfig;

  private running = false;
  private rafId: number | null = null;
  private lastTimestampMs: number | null = null;

  constructor(onTick: TickCallback, config: LoopConfig = GameConfig.loop) {
    this.onTick = onTick;
    this.config = config;
  }

  public start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimestampMs = null;
    this.rafId = requestAnimationFrame(this.frame);
  }

  public stop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastTimestampMs = null;
  }

  public isRunning(): boolean {
    return this.running;
  }

  private readonly frame = (timestampMs: number): void => {
    if (!this.running) {
      return;
    }

    if (this.lastTimestampMs === null) {
      this.lastTimestampMs = timestampMs;
    }

    const rawDeltaSeconds = (timestampMs - this.lastTimestampMs) / 1000;
    this.lastTimestampMs = timestampMs;

    const deltaTime = Math.min(
      Math.max(0, rawDeltaSeconds),
      this.config.maxDeltaTime,
    );

    if (deltaTime > 0) {
      this.onTick(deltaTime);
    }

    if (this.running) {
      this.rafId = requestAnimationFrame(this.frame);
    }
  };
}
