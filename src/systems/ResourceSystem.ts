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

/**
 * Simple, extensible player resource inventory system.
 * Awards exact 1 Stone per destroyed asteroid pixel (`stonePerPixel = 1`)
 * and notifies UI subscribers whenever balances change.
 */
export class ResourceSystem {
  private readonly config: AsteroidConfig;
  private readonly stock: Record<ResourceType, number> = {
    [ResourceType.STONE]: 0,
  };
  private readonly listeners = new Set<ResourceChangeListener>();

  constructor(config: AsteroidConfig = AsteroidValues) {
    this.config = config;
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
   * Awards Stone strictly proportional to the number of pixels actually destroyed (`1 px = 1 Stone`).
   * @returns Amount of Stone awarded (`0` if no pixels were destroyed).
   */
  public rewardDestroyedPixels(destroyedPixelCount: number): number {
    const validPixels = Math.max(0, Math.floor(destroyedPixelCount));
    if (validPixels <= 0) {
      return 0;
    }

    const reward = validPixels * Math.max(0, this.config.stonePerPixel);
    return this.add(ResourceType.STONE, reward);
  }

  public add(type: ResourceType, amount: number): number {
    const cleanAmount = Math.max(0, Math.floor(amount));
    if (cleanAmount <= 0) {
      return 0;
    }

    this.stock[type] += cleanAmount;
    const snapshot = this.getSnapshot();
    for (const listener of this.listeners) {
      listener(snapshot, cleanAmount, type);
    }

    return cleanAmount;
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
}
