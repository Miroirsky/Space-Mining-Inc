import {
  computeUpgradeCost,
  computeUpgradeMultiplier,
  UpgradeId,
  UpgradeValues,
  type UpgradeDefinition,
  type UpgradesConfig,
} from '../Value/Upgrades';
import { ResourceSystem, ResourceType } from './ResourceSystem';

export interface UpgradeStateView {
  readonly id: UpgradeId;
  readonly name: string;
  readonly description: string;
  readonly level: number;
  readonly currentMultiplier: number;
  readonly nextMultiplier: number;
  readonly nextCost: number;
  readonly canAfford: boolean;
}

export type UpgradeChangeListener = (states: readonly UpgradeStateView[]) => void;

/**
 * Generic, data-driven upgrade progression system managing independent levels,
 * Stone costs, and compounding x1.5 multipliers for all configured upgrades.
 */
export class UpgradeSystem {
  private readonly resources: ResourceSystem;
  private readonly definitionsById = new Map<UpgradeId, UpgradeDefinition>();
  private readonly orderedDefinitions: readonly UpgradeDefinition[];
  private readonly levels = new Map<UpgradeId, number>();
  private readonly listeners = new Set<UpgradeChangeListener>();
  private readonly unsubscribeResources: () => void;

  constructor(
    resources: ResourceSystem,
    config: UpgradesConfig = UpgradeValues,
  ) {
    this.resources = resources;
    this.orderedDefinitions = config.definitions;

    for (let i = 0; i < config.definitions.length; i++) {
      const def = config.definitions[i]!;
      this.definitionsById.set(def.id, def);
      this.levels.set(def.id, 0);
    }

    // Re-notify UI subscribers whenever Stone balance changes so button affordability updates live.
    this.unsubscribeResources = this.resources.onChange(() => {
      this.notifyListeners();
    });
  }

  public getLevel(id: UpgradeId): number {
    return this.levels.get(id) ?? 0;
  }

  public getMultiplier(id: UpgradeId): number {
    const def = this.getDefinition(id);
    return computeUpgradeMultiplier(def, this.getLevel(id));
  }

  public getNextMultiplier(id: UpgradeId): number {
    const def = this.getDefinition(id);
    return computeUpgradeMultiplier(def, this.getLevel(id) + 1);
  }

  public getNextCost(id: UpgradeId): number {
    const def = this.getDefinition(id);
    return computeUpgradeCost(def, this.getLevel(id));
  }

  public canPurchase(id: UpgradeId): boolean {
    const cost = this.getNextCost(id);
    return this.resources.canAfford(ResourceType.STONE, cost);
  }

  /**
   * Purchases one level of `id` if the player possesses enough Stone.
   * Immediately increments the upgrade level and notifies listeners.
   */
  public purchase(id: UpgradeId): boolean {
    const cost = this.getNextCost(id);
    if (!this.resources.spend(ResourceType.STONE, cost)) {
      return false;
    }

    const nextLevel = this.getLevel(id) + 1;
    this.levels.set(id, nextLevel);
    this.notifyListeners();
    return true;
  }

  public getUpgradeState(id: UpgradeId): UpgradeStateView {
    const def = this.getDefinition(id);
    const level = this.getLevel(id);
    const nextCost = computeUpgradeCost(def, level);

    return {
      id: def.id,
      name: def.name,
      description: def.description,
      level,
      currentMultiplier: computeUpgradeMultiplier(def, level),
      nextMultiplier: computeUpgradeMultiplier(def, level + 1),
      nextCost,
      canAfford: this.resources.canAfford(ResourceType.STONE, nextCost),
    };
  }

  public getAllUpgradeStates(): UpgradeStateView[] {
    return this.orderedDefinitions.map((def) => this.getUpgradeState(def.id));
  }

  public onChange(listener: UpgradeChangeListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public destroy(): void {
    this.unsubscribeResources();
    this.listeners.clear();
  }

  private getDefinition(id: UpgradeId): UpgradeDefinition {
    const def = this.definitionsById.get(id);
    if (!def) {
      throw new Error(`Définition d'amélioration introuvable pour "${id}".`);
    }
    return def;
  }

  private notifyListeners(): void {
    if (this.listeners.size === 0) {
      return;
    }
    const states = this.getAllUpgradeStates();
    for (const listener of this.listeners) {
      listener(states);
    }
  }
}
