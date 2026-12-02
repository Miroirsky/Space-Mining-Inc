import { describe, expect, it } from 'vitest';
import { AsteroidValues } from '../src/Value/Asteroids';
import { ShipValues } from '../src/Value/Ship';
import { UpgradeId } from '../src/Value/Upgrades';
import { Asteroid } from '../src/entities/Asteroid';
import { Ship } from '../src/entities/Ship';
import { AsteroidDestructionSystem } from '../src/systems/AsteroidDestructionSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { PhysicsSystem } from '../src/systems/PhysicsSystem';
import { ResourceSystem, ResourceType } from '../src/systems/ResourceSystem';
import { UpgradeSystem } from '../src/systems/UpgradeSystem';
import { formatMultiplier } from '../src/ui/UpgradePanel';
import { Vector2 } from '../src/utils/Vector2';
import { Camera } from '../src/world/Camera';
import { World } from '../src/world/World';

function buildSolidDisk(radius: number): Asteroid {
  const asteroid = new Asteroid(1, 1000, Vector2.zero(), AsteroidValues);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius) {
        asteroid.addSettledPixel(x, y, 0x475569);
      }
    }
  }
  asteroid.transitionToCompressing();
  asteroid.activatePhysics(AsteroidValues);
  return asteroid;
}

describe('UpgradeSystem (Multiplicative x1.5 Progression & Costs)', () => {
  it('computes independent compounding x1.5 multipliers (1 -> 1.5 -> 2.25 -> 3.375) and growing costs', () => {
    const resources = new ResourceSystem();
    const upgrades = new UpgradeSystem(resources);

    // Initially unaffordable with 0 Stone
    expect(upgrades.canPurchase(UpgradeId.DAMAGE)).toBe(false);
    expect(upgrades.purchase(UpgradeId.DAMAGE)).toBe(false);
    expect(upgrades.getLevel(UpgradeId.DAMAGE)).toBe(0);
    expect(upgrades.getMultiplier(UpgradeId.DAMAGE)).toBe(1);
    expect(upgrades.getNextMultiplier(UpgradeId.DAMAGE)).toBeCloseTo(1.5);

    // Fund Stone and buy 3 levels of Damage independently of Speed and Stone Gain
    resources.add(ResourceType.STONE, 1000);

    const cost0 = upgrades.getNextCost(UpgradeId.DAMAGE);
    expect(upgrades.purchase(UpgradeId.DAMAGE)).toBe(true);
    expect(upgrades.getLevel(UpgradeId.DAMAGE)).toBe(1);
    expect(upgrades.getMultiplier(UpgradeId.DAMAGE)).toBeCloseTo(1.5);
    expect(formatMultiplier(upgrades.getMultiplier(UpgradeId.DAMAGE))).toBe('×1,5');

    const cost1 = upgrades.getNextCost(UpgradeId.DAMAGE);
    expect(cost1).toBeGreaterThan(cost0);
    expect(upgrades.purchase(UpgradeId.DAMAGE)).toBe(true);
    expect(upgrades.getLevel(UpgradeId.DAMAGE)).toBe(2);
    expect(upgrades.getMultiplier(UpgradeId.DAMAGE)).toBeCloseTo(2.25);
    expect(formatMultiplier(upgrades.getMultiplier(UpgradeId.DAMAGE))).toBe('×2,25');

    const cost2 = upgrades.getNextCost(UpgradeId.DAMAGE);
    expect(cost2).toBeGreaterThan(cost1);
    expect(upgrades.purchase(UpgradeId.DAMAGE)).toBe(true);
    expect(upgrades.getLevel(UpgradeId.DAMAGE)).toBe(3);
    expect(upgrades.getMultiplier(UpgradeId.DAMAGE)).toBeCloseTo(3.375);
    expect(formatMultiplier(upgrades.getMultiplier(UpgradeId.DAMAGE))).toBe('×3,375');

    // Exact Stone deducted; other upgrades remain independent at level 0 (x1)
    expect(resources.getStone()).toBe(1000 - cost0 - cost1 - cost2);
    expect(upgrades.getLevel(UpgradeId.SPEED)).toBe(0);
    expect(upgrades.getMultiplier(UpgradeId.SPEED)).toBe(1);
    expect(upgrades.getLevel(UpgradeId.STONE_GAIN)).toBe(0);
    expect(upgrades.getMultiplier(UpgradeId.STONE_GAIN)).toBe(1);
  });

  it('immediately applies Speed, Damage, and Stone Gain multipliers without double-counting pixels', () => {
    const resources = new ResourceSystem();
    resources.add(ResourceType.STONE, 2000);
    const upgrades = new UpgradeSystem(resources);

    // 1. Speed upgrade immediately scales ship maxSpeed and thrustAcceleration
    const ship = new Ship(Vector2.zero());
    expect(ship.maxSpeed).toBe(ShipValues.maxSpeed);

    upgrades.purchase(UpgradeId.SPEED);
    upgrades.purchase(UpgradeId.SPEED); // Level 2 => x2.25
    ship.applySpeedMultiplier(upgrades.getMultiplier(UpgradeId.SPEED));

    expect(ship.maxSpeed).toBeCloseTo(ShipValues.maxSpeed * 2.25);
    expect(ship.thrustAcceleration).toBeCloseTo(
      ShipValues.acceleration * 2.25,
    );

    // 2. Damage upgrade increases asteroid pixels destroyed on identical impact speed
    const camera = new Camera(480, 270);
    const physics = new PhysicsSystem();
    const collisionsBase = new CollisionSystem();
    const collisionsUpgraded = new CollisionSystem();
    const destructionBase = new AsteroidDestructionSystem();
    const destructionUpgraded = new AsteroidDestructionSystem();

    upgrades.purchase(UpgradeId.DAMAGE);
    upgrades.purchase(UpgradeId.DAMAGE); // Level 2 => x2.25
    destructionUpgraded.setDamageMultiplier(
      upgrades.getMultiplier(UpgradeId.DAMAGE),
    );

    const astBase = buildSolidDisk(18);
    const shipBase = new Ship(new Vector2(-(astBase.radius + 7.4), 0));
    shipBase.velocity = new Vector2(130, 0);
    const worldBase = new World(camera, shipBase);
    worldBase.setAsteroid(astBase);

    const astUpgraded = buildSolidDisk(18);
    const shipUpgraded = new Ship(new Vector2(-(astUpgraded.radius + 7.4), 0));
    shipUpgraded.velocity = new Vector2(130, 0);
    const worldUpgraded = new World(camera, shipUpgraded);
    worldUpgraded.setAsteroid(astUpgraded);

    physics.update(worldBase, 1 / 60);
    const baseDestroyed = destructionBase.applyImpact(
      worldBase,
      collisionsBase.update(worldBase, 1 / 60),
    ).destroyedPixels;

    physics.update(worldUpgraded, 1 / 60);
    const upgradedImpact = collisionsUpgraded.update(worldUpgraded, 1 / 60);
    const upgradedDestroyed = destructionUpgraded.applyImpact(
      worldUpgraded,
      upgradedImpact,
    ).destroyedPixels;

    expect(baseDestroyed).toBeGreaterThan(0);
    expect(upgradedDestroyed).toBeGreaterThan(baseDestroyed * 1.6);

    // 3. Stone Gain upgrade multiplies Stone earned per destroyed pixel without double-counting
    upgrades.purchase(UpgradeId.STONE_GAIN);
    upgrades.purchase(UpgradeId.STONE_GAIN);
    upgrades.purchase(UpgradeId.STONE_GAIN); // Level 3 => x3.375

    const stoneBeforeHit = resources.getStone();
    resources.setStoneGainMultiplier(
      upgrades.getMultiplier(UpgradeId.STONE_GAIN),
    );

    const gained = resources.rewardDestroyedPixels(upgradedDestroyed);
    expect(gained).toBeCloseTo(upgradedDestroyed * 3.375);
    expect(resources.getStone()).toBeCloseTo(stoneBeforeHit + gained);

    // Re-applying impact at the already-destroyed crater destroys 0 pixels and grants 0 Stone
    const duplicateAttempt = astUpgraded.removePixelsInRadius(
      upgradedImpact!.localImpactPoint.x,
      upgradedImpact!.localImpactPoint.y,
      destructionUpgraded.computeCraterRadius(
        upgradedImpact!.relativeImpactSpeed,
      ),
    );
    expect(duplicateAttempt).toBe(0);
    expect(resources.rewardDestroyedPixels(duplicateAttempt)).toBe(0);

    upgrades.destroy();
  });
});
