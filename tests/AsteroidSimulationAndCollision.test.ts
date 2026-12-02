import { describe, expect, it } from 'vitest';
import { AsteroidValues, type AsteroidConfig } from '../src/Value/Asteroids';
import { Asteroid, AsteroidState } from '../src/entities/Asteroid';
import { Ship } from '../src/entities/Ship';
import { AsteroidCompressionSystem } from '../src/systems/AsteroidCompressionSystem';
import { AsteroidGenerationSystem } from '../src/systems/AsteroidGenerationSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { PhysicsSystem } from '../src/systems/PhysicsSystem';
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

function createSolidifiedAsteroid(
  radius: number,
  config: AsteroidConfig = AsteroidValues,
): Asteroid {
  const asteroid = new Asteroid(1, radius * 2 + 4, Vector2.zero(), config);
  for (let y = -radius; y <= radius; y++) {
    for (let x = -radius; x <= radius; x++) {
      if (x * x + y * y <= radius * radius) {
        asteroid.addSettledPixel(x, y, 0x475569);
      }
    }
  }
  asteroid.transitionToCompressing();
  asteroid.activatePhysics(config);
  return asteroid;
}

describe('AsteroidCompressionSystem (Natural Harmonic Compaction)', () => {
  it('produces a globally round silhouette with natural irregularities while preserving all pixels and minerals', () => {
    const asteroid = new Asteroid(7, 450);

    // Scatter 450 pixels into an artificial cross/square arrangement with mineral tags
    let added = 0;
    for (let y = -35; y <= 35 && added < 450; y++) {
      for (let x = -35; x <= 35 && added < 450; x++) {
        if (Math.abs(x) <= 4 || Math.abs(y) <= 4) {
          const mineral = added % 10 === 0 ? 'cobalt' : undefined;
          if (asteroid.addSettledPixel(x, y, 0x475569, mineral)) {
            added += 1;
          }
        }
      }
    }

    const initialCount = asteroid.size;
    const initialMineralCount = asteroid.settledPixels.filter(
      (p) => p.mineral === 'cobalt',
    ).length;

    asteroid.transitionToCompressing();
    const compression = new AsteroidCompressionSystem();
    compression.compressToCompletion(asteroid);

    expect(asteroid.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    // Exact preservation of pixels, distinct grid cells, and mineral tags
    expect(asteroid.size).toBe(initialCount);
    const preservedMineralCount = asteroid.settledPixels.filter(
      (p) => p.mineral === 'cobalt',
    ).length;
    expect(preservedMineralCount).toBe(initialMineralCount);

    let occupiedCells = 0;
    for (const px of asteroid.settledPixels) {
      if (asteroid.isOccupied(px.x, px.y)) {
        occupiedCells += 1;
      }
    }
    expect(occupiedCells).toBe(initialCount);

    // Measure outer radius across 8 angular octants to verify roundness (no square/cross corners)
    const octantMaxRadii = new Array<number>(8).fill(0);
    for (const px of asteroid.settledPixels) {
      const r = Math.hypot(px.x, px.y);
      const angle = Math.atan2(px.y, px.x);
      const octant = Math.floor(((angle + Math.PI) / (Math.PI * 2)) * 8) % 8;
      octantMaxRadii[octant] = Math.max(octantMaxRadii[octant]!, r);
    }

    const minOctantR = Math.min(...octantMaxRadii);
    const maxOctantR = Math.max(...octantMaxRadii);

    // Globally round (aspect ratio >= 0.78 across all 8 octants), yet naturally irregular (< 1.0)
    expect(minOctantR / maxOctantR).toBeGreaterThanOrEqual(0.78);
    expect(minOctantR).toBeLessThan(maxOctantR);
  });

  it('works cleanly on tiny asteroids as well as multi-asteroid batches', () => {
    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(-180, 0)),
    );

    const tiny = new Asteroid(1, 5, new Vector2(-60, 0));
    tiny.addSettledPixel(0, 0, 0x334155);
    tiny.addSettledPixel(0, -10, 0x334155);
    tiny.addSettledPixel(0, 10, 0x334155);
    tiny.addSettledPixel(-10, 0, 0x334155);
    tiny.addSettledPixel(10, 0, 0x334155);
    tiny.transitionToCompressing();

    const medium = new Asteroid(2, 120, new Vector2(60, 0));
    for (let i = 0; i < 120; i++) {
      medium.addSettledPixel((i % 12) * 2 - 12, Math.floor(i / 12) * 2 - 10, 0x475569);
    }
    medium.transitionToCompressing();

    world.asteroids.add(tiny);
    world.asteroids.add(medium);

    const compression = new AsteroidCompressionSystem();
    while (
      tiny.state === AsteroidState.COMPRESSING ||
      medium.state === AsteroidState.COMPRESSING
    ) {
      compression.update(world);
    }

    expect(tiny.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(tiny.size).toBe(5);
    expect(tiny.maxPixelDistance).toBeLessThanOrEqual(2);

    expect(medium.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(medium.size).toBe(120);
  });

  it('compacts several thousand pixels rapidly, deterministically, and transitions to PHYSICS_ACTIVE', () => {
    const largeConfig: AsteroidConfig = {
      ...AsteroidValues,
      pixelCount: 2500,
      pxPerSecond: 10000,
      pixelTravelTime: 0.05,
    };

    const buildSpikyAsteroid = () => {
      const world = new World(
        new Camera(480, 270),
        new Ship(new Vector2(200, 0)),
      );
      const gen = new AsteroidGenerationSystem(
        largeConfig,
        createSeededRandom(777),
      );
      const ast = gen.startGeneration(world);
      while (ast.state === AsteroidState.GENERATING) {
        gen.update(world, 1 / 60);
      }
      return { world, ast };
    };

    const runA = buildSpikyAsteroid();
    const runB = buildSpikyAsteroid();

    expect(runA.ast.settledPixels.length).toBeGreaterThan(2000);
    expect(runA.ast.state).toBe(AsteroidState.COMPRESSING);

    const preCompressionRadius = runA.ast.maxPixelDistance;
    const pixelCountBefore = runA.ast.settledPixels.length;

    const compA = new AsteroidCompressionSystem(largeConfig);
    const compB = new AsteroidCompressionSystem(largeConfig);

    const startMs = performance.now();
    compA.compressToCompletion(runA.ast);
    const elapsedMs = performance.now() - startMs;

    // Step runB across multiple update() calls to verify framerate-independent determinism
    while (runB.ast.state === AsteroidState.COMPRESSING) {
      compB.update(runB.world);
    }

    expect(elapsedMs).toBeLessThan(250);
    expect(runA.ast.state).toBe(AsteroidState.PHYSICS_ACTIVE);
    expect(runA.ast.settledPixels).toHaveLength(pixelCountBefore);
    expect(runA.ast.maxPixelDistance).toBeLessThan(preCompressionRadius);

    // Deterministic final silhouette across both runs
    expect(runA.ast.maxPixelDistance).toBeCloseTo(runB.ast.maxPixelDistance, 6);
  });
});

describe('Asteroid Physics, Screen Boundaries & Ship Collisions', () => {
  it('keeps physics and collisions strictly inactive during GENERATING and COMPRESSING', () => {
    const ship = new Ship(Vector2.zero());
    ship.velocity = new Vector2(80, 0);
    const world = new World(new Camera(480, 270), ship);

    const asteroid = new Asteroid(1, 30);
    asteroid.addSettledPixel(0, 0, 0x475569);
    asteroid.velocity = new Vector2(50, 0);
    world.setAsteroid(asteroid);

    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();

    // During GENERATING: asteroid does not move and ship does not collide with it
    expect(asteroid.state).toBe(AsteroidState.GENERATING);
    physics.update(world, 0.1);
    expect(collisions.update(world)).toBeNull();
    expect(asteroid.position).toEqual(Vector2.zero());

    // During COMPRESSING: still no rigid-body motion or ship collision
    asteroid.transitionToCompressing();
    expect(asteroid.state).toBe(AsteroidState.COMPRESSING);
    physics.update(world, 0.1);
    expect(collisions.update(world)).toBeNull();
    expect(asteroid.position).toEqual(Vector2.zero());
  });

  it('preserves asteroid inertia with zero friction in free space (even at very low speed)', () => {
    const world = new World(
      new Camera(480, 270),
      new Ship(new Vector2(-180, -90)),
    );
    const asteroid = createSolidifiedAsteroid(8);
    asteroid.velocity = new Vector2(0.2, -0.15); // Below ship rest threshold, must NOT snap to 0!
    world.setAsteroid(asteroid);

    const physics = new PhysicsSystem();
    for (let i = 0; i < 120; i++) {
      physics.update(world, 1 / 60);
    }

    expect(asteroid.velocity.x).toBeCloseTo(0.2, 8);
    expect(asteroid.velocity.y).toBeCloseTo(-0.15, 8);
    expect(asteroid.position.x).toBeCloseTo(0.4, 5);
    expect(asteroid.position.y).toBeCloseTo(-0.3, 5);
  });

  it('applies a progressive restoring force near screen edges to keep the asteroid on screen', () => {
    const camera = new Camera(480, 270); // X bounds: [-240, +240]
    const world = new World(camera, new Ship(new Vector2(-150, 0)));
    const asteroid = createSolidifiedAsteroid(10);
    world.setAsteroid(asteroid);

    const physics = new PhysicsSystem();

    // Near center (x = 50): zero boundary force
    asteroid.position = new Vector2(50, 0);
    physics.applyScreenBoundaryForce(asteroid, camera);
    expect(asteroid.acceleration.length()).toBe(0);

    // Entering right margin (x = 210 > 240 - 45 = 195): inward (-X) force
    asteroid.position = new Vector2(210, 0);
    physics.applyScreenBoundaryForce(asteroid, camera);
    const shallowAccelX = asteroid.acceleration.x;
    expect(shallowAccelX).toBeLessThan(0);
    asteroid.clearForces();

    // Closer to right edge (x = 235): strictly stronger inward (-X) force
    asteroid.position = new Vector2(235, 0);
    physics.applyScreenBoundaryForce(asteroid, camera);
    const deepAccelX = asteroid.acceleration.x;
    expect(deepAccelX).toBeLessThan(shallowAccelX);
    asteroid.clearForces();

    // Launching asteroid toward right edge: smoothly rebounds before leaving the screen
    asteroid.position = new Vector2(180, 0);
    asteroid.velocity = new Vector2(60, 0);

    let maxReachedX = asteroid.position.x;
    for (let i = 0; i < 180; i++) {
      physics.update(world, 1 / 60);
      maxReachedX = Math.max(maxReachedX, asteroid.position.x);
    }

    expect(maxReachedX).toBeLessThan(240 + asteroid.radius);
    expect(asteroid.velocity.x).toBeLessThan(0); // Rebounded back toward screen interior
  });

  it('resolves ship-asteroid collisions with mass-dependent impulses and prevents tunneling', () => {
    const camera = new Camera(480, 270);

    // Light vs heavy asteroid comparison
    const lightAsteroid = createSolidifiedAsteroid(6);
    const heavyAsteroid = createSolidifiedAsteroid(16);
    expect(heavyAsteroid.mass).toBeGreaterThan(lightAsteroid.mass);

    const shipA = new Ship(new Vector2(-(lightAsteroid.radius + 7), 0));
    shipA.rotation = 0;
    shipA.velocity = new Vector2(120, 0);

    const shipB = new Ship(new Vector2(-(heavyAsteroid.radius + 7), 0));
    shipB.rotation = 0;
    shipB.velocity = new Vector2(120, 0);

    const worldA = new World(camera, shipA);
    worldA.setAsteroid(lightAsteroid);

    const worldB = new World(camera, shipB);
    worldB.setAsteroid(heavyAsteroid);

    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();

    for (let i = 0; i < 15; i++) {
      physics.update(worldA, 1 / 60);
      collisions.update(worldA);

      physics.update(worldB, 1 / 60);
      collisions.update(worldB);
    }

    // Both ships slowed/rebounded, both asteroids pushed in +X direction
    expect(shipA.velocity.x).toBeLessThan(120);
    expect(shipB.velocity.x).toBeLessThan(120);
    expect(lightAsteroid.velocity.x).toBeGreaterThan(0);
    expect(heavyAsteroid.velocity.x).toBeGreaterThan(0);

    // Lighter asteroid gains more recoil velocity than heavier asteroid
    expect(lightAsteroid.velocity.x).toBeGreaterThan(heavyAsteroid.velocity.x);

    // Anti-tunneling check: ship remains strictly on the left (-X) side of the asteroid
    expect(shipB.position.x).toBeLessThan(heavyAsteroid.position.x);
  });
});
