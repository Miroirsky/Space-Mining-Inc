/**
 * Centralized configuration and pure progression formulas for player upgrades.
 *
 * Every upgrade follows a compounding +50% multiplicative progression per level:
 *   Level 0 -> x1
 *   Level 1 -> x1.5
 *   Level 2 -> x2.25
 *   Level 3 -> x3.375
 *   Level L -> 1.5^L
 */
export const UpgradeId = {
  DAMAGE: 'damage',
  SPEED: 'speed',
  STONE_GAIN: 'stoneGain',
} as const;

export type UpgradeId = (typeof UpgradeId)[keyof typeof UpgradeId];

export interface UpgradeDefinition {
  readonly id: UpgradeId;
  readonly name: string;
  readonly description: string;
  /** Stone cost to upgrade from Level 0 to Level 1. */
  readonly baseCost: number;
  /** Multiplicative cost scaling per level (`cost(L) = round(baseCost * costGrowthFactor^L)`). */
  readonly costGrowthFactor: number;
  /** Multiplicative effect factor per level (`1.5` = +50% per purchase). */
  readonly multiplierFactor: number;
}

export interface UpgradesConfig {
  readonly multiplierFactor: number;
  readonly definitions: readonly UpgradeDefinition[];
}

export const UPGRADE_MULTIPLIER_FACTOR = 1.5;

export const UpgradeValues: UpgradesConfig = {
  multiplierFactor: UPGRADE_MULTIPLIER_FACTOR,
  definitions: [
    {
      id: UpgradeId.DAMAGE,
      name: 'Dégâts',
      description: 'Augmente les dégâts infligés aux astéroïdes lors des collisions.',
      baseCost: 25,
      costGrowthFactor: 1.85,
      multiplierFactor: UPGRADE_MULTIPLIER_FACTOR,
    },
    {
      id: UpgradeId.SPEED,
      name: 'Vitesse',
      description: 'Augmente la vitesse et la propulsion du vaisseau.',
      baseCost: 30,
      costGrowthFactor: 1.9,
      multiplierFactor: UPGRADE_MULTIPLIER_FACTOR,
    },
    {
      id: UpgradeId.STONE_GAIN,
      name: 'Gains de Stone',
      description: 'Multiplie les Stones obtenues par pixel détruit.',
      baseCost: 40,
      costGrowthFactor: 2.0,
      multiplierFactor: UPGRADE_MULTIPLIER_FACTOR,
    },
  ],
};

/**
 * Computes the exact compounding multiplier for a given upgrade level (`1.5^level`).
 */
export function computeUpgradeMultiplier(
  definition: UpgradeDefinition,
  level: number,
): number {
  const safeLevel = Math.max(0, Math.floor(level));
  return Math.pow(definition.multiplierFactor, safeLevel);
}

/**
 * Computes the Stone cost required to purchase the next level (`level -> level + 1`).
 */
export function computeUpgradeCost(
  definition: UpgradeDefinition,
  level: number,
): number {
  const safeLevel = Math.max(0, Math.floor(level));
  return Math.max(
    1,
    Math.round(
      definition.baseCost * Math.pow(definition.costGrowthFactor, safeLevel),
    ),
  );
}
