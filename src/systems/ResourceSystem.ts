import { AsteroidValues, type AsteroidConfig } from '../Value/Asteroids';

export const ResourceType = {
  STONE: 'stone',
} as const;

export type ResourceType = (typeof ResourceType)[keyof typeof ResourceType];

export type ResourceSnapshot = Readonly<Record<ResourceType, number>>;
export type ResourceChangeListener = (
  snapshot: ResourceSnapshot,
  delta: number,
  changedType: ResourceType,
) => void;

function cleanPrecision(value: number): number {
  return Math.round(value * 1e6) / 1e6;
}

/**
 * Extensible player resource inventory managing Stone gains, upgrade spending,
 * and multiplicative Stone yield bonuses without ever double-counting destroyed pixels.
 */
export class ResourceSystem {
  private readonly config: AsteroidConfig;
  private readonly stock: Record<ResourceType, number> = {
    [ResourceType.STONE]: 0,
  };
  private stoneGainMultiplier = 1;
  private readonly listeners = new Set<ResourceChangeListener>();

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
  }

  public setStoneGainMultiplier(multiplier: number): void {
    this.stoneGainMultiplier = Math.max(0, multiplier);
  }

  public getStoneGainMultiplier(): number {
    return this.stoneGainMultiplier;
  }

  public getAmount(type: ResourceType): number {
    return this.stock[type];
  }

  public getStone(): number {
    return this.stock[ResourceType.STONE];
  }

  public getSnapshot(): ResourceSnapshot {
    return { ...this.stock };
  }

  /**
   * Awards Stone for newly destroyed pixels applying the active `stoneGainMultiplier`
   * (`destroyedPixels * stonePerPixel * stoneGainMultiplier`).
   */
  public rewardDestroyedPixels(destroyedPixelCount: number): number {
    const validPixels = Math.max(0, Math.floor(destroyedPixelCount));
    if (validPixels <= 0) {
      return 0;
    }

    const basePerPixel = Math.max(0, this.config.stonePerPixel);
    const reward = cleanPrecision(
      validPixels * basePerPixel * this.stoneGainMultiplier,
    );
    return this.add(ResourceType.STONE, reward);
  }

  public add(type: ResourceType, amount: number): number {
    const cleanAmount = cleanPrecision(Math.max(0, amount));
    if (cleanAmount <= 0) {
      return 0;
    }

    this.stock[type] = cleanPrecision(this.stock[type] + cleanAmount);
    this.notify(cleanAmount, type);
    return cleanAmount;
  }

  public canAfford(type: ResourceType, cost: number): boolean {
    if (cost <= 0) {
      return true;
    }
    return this.stock[type] + 1e-9 >= cost;
  }

  /**
   * Atomically deducts `cost` from `type` if affordable.
   * @returns `true` if the purchase succeeded, `false` if insufficient funds.
   */
  public spend(type: ResourceType, cost: number): boolean {
    const cleanCost = cleanPrecision(Math.max(0, cost));
    if (cleanCost <= 0) {
      return true;
    }
    if (!this.canAfford(type, cleanCost)) {
      return false;
    }

    this.stock[type] = cleanPrecision(Math.max(0, this.stock[type] - cleanCost));
    this.notify(-cleanCost, type);
    return true;
  }

  public onChange(listener: ResourceChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public clearListeners(): void {
    this.listeners.clear();
  }

  private notify(delta: number, changedType: ResourceType): void {
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, delta, changedType);
    }
  }
}
