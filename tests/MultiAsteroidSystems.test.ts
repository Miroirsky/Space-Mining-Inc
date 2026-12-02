import { describe, expect, it } from 'vitest';
import { AsteroidValues, type AsteroidConfig } from '../src/Value/Asteroids';
import { Asteroid, AsteroidState } from '../src/entities/Asteroid';
import { Ship } from '../src/entities/Ship';
import { AsteroidCollisionSystem } from '../src/systems/AsteroidCollisionSystem';
import { AsteroidCompressionSystem } from '../src/systems/AsteroidCompressionSystem';
import { AsteroidDestructionSystem } from '../src/systems/AsteroidDestructionSystem';
import { AsteroidFragmentationSystem } from '../src/systems/AsteroidFragmentationSystem';
import { AsteroidGenerationSystem } from '../src/systems/AsteroidGenerationSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { ExplosionSystem } from '../src/systems/ExplosionSystem';
import { MovementSystem } from '../src/systems/MovementSystem';
import { PhysicsSystem } from '../src/systems/PhysicsSystem';
import { ResourceSystem } from '../src/systems/ResourceSystem';
import { Vector2 } from '../src/utils/Vector2';
import { Camera } from '../src/world/Camera';
import { World } from '../src/world/World';

function createSeededRandom(seed = 2026): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

function buildSolidAsteroid(
  world: World,
  radius: number,
  position: Vector2,
  config: AsteroidConfig = AsteroidValues,
): Asteroid {
  const asteroid = new Asteroid(
    world.asteroids.allocateId(),
    500,
    position,
    config,
  );
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius) {
        asteroid.addSettledPixel(x, y, 0x475569);
      }
    }
  }
  asteroid.transitionToCompressing();
  asteroid.activatePhysics(config);
  world.asteroids.add(asteroid);
  return asteroid;
}

describe('ExplosionSystem (Pixel-Art Impact Particles)', () => {
  it('spawns pixel particles at impact point scaled by violence and cleans them up after fade-out', () => {
    const explosions = new ExplosionSystem(undefined, createSeededRandom(11));
    const impactPoint = new Vector2(42, -18);
    const normal = new Vector2(-1, 0);

    const weakCount = explosions.spawnImpactExplosion(
      impactPoint,
      normal,
      20,
      150,
    );
    explosions.clear();

    const strongCount = explosions.spawnImpactExplosion(
      impactPoint,
      normal,
      150,
      150,
    );

    expect(weakCount).toBeGreaterThan(0);
    expect(strongCount).toBeGreaterThan(weakCount * 2);

    // Particles start at impact point and expand rapidly via deltaTime
    explosions.update(0.05);
    const particles = explosions.getParticles();
    expect(particles.length).toBeGreaterThan(0);

    let maxSpread = 0;
    for (const p of particles) {
      maxSpread = Math.max(
        maxSpread,
        Math.hypot(p.x - impactPoint.x, p.y - impactPoint.y),
      );
      expect([1, 2, 3]).toContain(p.pixelSize);
    }
    expect(maxSpread).toBeGreaterThan(2);

    // All particles expire and are cleaned up after maxLifetime
    for (let i = 0; i < 60; i++) {
      explosions.update(1 / 60);
    }
    expect(explosions.activeParticleCount).toBe(0);
  });
});

describe('Strong Ship Knockback & Anti-Sticking', () => {
  it('strongly repels the ship in the opposite direction without sticking even while thrust is held', () => {
    const camera = new Camera(480, 270);
    const ship = new Ship(new Vector2(-21.4, 0));
    ship.rotation = 0;
    ship.velocity = new Vector2(130, 0);

    const world = new World(camera, ship);
    const asteroid = buildSolidAsteroid(world, 13, Vector2.zero());

    const movement = new MovementSystem();
    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();

    let impactEvents = 0;
    for (let i = 0; i < 12; i++) {
      const dt = 1 / 60;
      // Player keeps holding left-click directly on the asteroid center (0, 0)
      movement.updateShip(
        ship,
        { targetWorldPosition: Vector2.zero(), isThrusting: true },
        dt,
      );
      physics.update(world, dt);
      const impacts = collisions.updateAll(world, dt);
      impactEvents += impacts.length;
    }

    // Exactly 1 clean impact event (no repeated micro-collision spam)
    expect(impactEvents).toBe(1);
    // Ship was decisively knocked backward (-X) well away from the asteroid surface
    expect(ship.velocity.x).toBeLessThan(-60);
    expect(ship.position.x).toBeLessThan(-30);
    // Asteroid received opposite (+X) momentum
    expect(asteroid.velocity.x).toBeGreaterThan(0);
  });
});

describe('Multiple Simultaneous Asteroids', () => {
  it('supports generating, compressing, moving, and harvesting multiple independent asteroids', () => {
    const fastGenConfig: AsteroidConfig = {
      ...AsteroidValues,
      pixelCount: 60,
      pxPerSecond: 1000,
      pixelTravelTime: 0.08,
    };

    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(-200, 0)),
    );
    const gen = new AsteroidGenerationSystem(
      fastGenConfig,
      createSeededRandom(55),
    );
    const comp = new AsteroidCompressionSystem(fastGenConfig);
    const physics = new PhysicsSystem(undefined, fastGenConfig);

    // Spawn 3 independent asteroids via repeated calls
    const ast1 = gen.startGeneration(world);
    const ast2 = gen.startGeneration(world);
    const ast3 = gen.startGeneration(world);

    expect(world.asteroids.count).toBe(3);
    expect(ast1.position).not.toEqual(ast2.position);

    for (let i = 0; i < 60; i++) {
      gen.update(world, 1 / 60);
      comp.update(world);
      physics.update(world, 1 / 60);
    }

    expect(ast1.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(ast2.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(ast3.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(ast1.size).toBe(60);
    expect(ast2.size).toBe(60);
    expect(ast3.size).toBe(60);
  });
});

describe('AsteroidFragmentationSystem (Splitting in Two)', () => {
  it('splits an asteroid into two PHYSICS_ACTIVE fragments with exact pixel conservation and Stone harvestability', () => {
    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(-180, 0)),
    );
    const parent = buildSolidAsteroid(world, 9, new Vector2(10, -5));
    parent.velocity = new Vector2(15, -8);

    const originalPixelCount = parent.size;
    const originalMomentum = parent.velocity.scale(parent.mass);

    const fragmentation = new AsteroidFragmentationSystem();
    const fragments = fragmentation.splitAsteroid(
      world,
      parent,
      new Vector2(1, 0),
    );

    expect(fragments).not.toBeNull();
    const [fragA, fragB] = fragments!;

    // Exact pixel conservation: 0 pixels lost, 0 pixels duplicated
    expect(fragA.size).toBeGreaterThan(0);
    expect(fragB.size).toBeGreaterThan(0);
    expect(fragA.size + fragB.size).toBe(originalPixelCount);

    // Parent replaced by the two active fragments in world.asteroids
    expect(world.asteroids.count).toBe(2);
    expect(fragA.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(fragB.state).toBe(AsteroidState.PHYSICS_ACTIVE);

    // Slightly separated and conserving total linear momentum
    expect(fragA.position.distanceTo(fragB.position)).toBeGreaterThan(4);
    const newMomentum = fragA.velocity
      .scale(fragA.mass)
      .add(fragB.velocity.scale(fragB.mass));
    expect(newMomentum.x).toBeCloseTo(originalMomentum.x, 4);
    expect(newMomentum.y).toBeCloseTo(originalMomentum.y, 4);

    // Both fragments remain destructible via AsteroidDestructionSystem and yield exact 1 Stone per pixel
    const destruction = new AsteroidDestructionSystem();
    const collisions = new CollisionSystem();
    const resources = new ResourceSystem();

    const shipHitA = new Ship(
      fragA.position.add(new Vector2(-(fragA.radius + 7), 0)),
    );
    shipHitA.velocity = new Vector2(120, 0);
    const impactA = collisions.resolveShipAsteroidCollision(shipHitA, fragA);
    const destroyedFromA = impactA
      ? destruction.applyImpact(world, impactA).destroyedPixels
      : fragA.removePixelsInRadius(0, 0, 3);
    const destroyedFromB = fragB.removePixelsInRadius(0, 0, 3);
    resources.rewardDestroyedPixels(destroyedFromA);
    resources.rewardDestroyedPixels(destroyedFromB);

    expect(destroyedFromA).toBeGreaterThan(0);
    expect(destroyedFromB).toBeGreaterThan(0);
    expect(resources.getStone()).toBe(destroyedFromA + destroyedFromB);
  });
});

describe('AsteroidCollisionSystem (Fusion vs Mutual Destruction)', () => {
  it('fuses two asteroids on a moderate collision without creating or losing pixels or awarding Stone', () => {
    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(0, -110)),
    );
    const astA = buildSolidAsteroid(world, 6, new Vector2(-6.5, 0));
    const astB = buildSolidAsteroid(world, 6, new Vector2(6.5, 0));

    const totalPixelsBefore = astA.size + astB.size;

    // Relative approach speed = 30 px/s (between mergeMinSpeed=8 and destructionSpeed=55)
    astA.velocity = new Vector2(15, 0);
    astB.velocity = new Vector2(-15, 0);

    const physics = new PhysicsSystem();
    const compression = new AsteroidCompressionSystem();
    const interCollisions = new AsteroidCollisionSystem();
    const resources = new ResourceSystem();

    let mergedOccurred = false;
    for (let i = 0; i < 20; i++) {
      physics.update(world, 1 / 60);
      const events = interCollisions.update(world);
      for (const ev of events) {
        if (ev.type === 'merged') {
          mergedOccurred = true;
        }
        resources.rewardDestroyedPixels(ev.destroyedPixels);
      }
      compression.update(world);
    }

    expect(mergedOccurred).toBe(true);
    expect(world.asteroids.count).toBe(1);

    const mergedAsteroid = world.asteroids.getPrimary()!;
    expect(mergedAsteroid.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    // Exact pixel preservation: zero pixels created or lost, zero Stone awarded
    expect(mergedAsteroid.size).toBe(totalPixelsBefore);
    expect(resources.getStone()).toBe(0);
  });

  it('causes mutual pixel destruction and awards exact 1 Stone per destroyed pixel on violent inter-asteroid collision', () => {
    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(0, -110)),
    );
    const astA = buildSolidAsteroid(world, 7, new Vector2(-7.5, 0));
    const astB = buildSolidAsteroid(world, 7, new Vector2(7.5, 0));

    const initialTotalPixels = astA.size + astB.size;

    // Violent relative approach speed = 130 px/s (>= interAsteroidDestructionSpeed = 55)
    astA.velocity = new Vector2(65, 0);
    astB.velocity = new Vector2(-65, 0);

    const physics = new PhysicsSystem();
    const interCollisions = new AsteroidCollisionSystem();
    const resources = new ResourceSystem();

    let destructionEventCount = 0;
    for (let i = 0; i < 15; i++) {
      physics.update(world, 1 / 60);
      const events = interCollisions.update(world);
      for (const ev of events) {
        if (ev.type === 'destroyed') {
          destructionEventCount += 1;
          resources.rewardDestroyedPixels(ev.destroyedPixels);
        }
      }
    }

    expect(destructionEventCount).toBeGreaterThan(0);

    let remainingPixels = 0;
    for (const ast of world.asteroids.getAll()) {
      remainingPixels += ast.size;
    }

    const expectedDestroyed = initialTotalPixels - remainingPixels;
    expect(expectedDestroyed).toBeGreaterThan(10);
    // Exact 1 Stone per destroyed pixel, zero duplicate rewards
    expect(resources.getStone()).toBe(expectedDestroyed);
  });
});
