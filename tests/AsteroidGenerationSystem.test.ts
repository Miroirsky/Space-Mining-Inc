import { describe, expect, it } from 'vitest';
import { AsteroidValues, type AsteroidConfig } from '../src/Value/Asteroids';
import { ShipValues } from '../src/Value/Ship';
import { Ship } from '../src/entities/Ship';
import { AsteroidGenerationSystem } from '../src/systems/AsteroidGenerationSystem';
import { Vector2 } from '../src/utils/Vector2';
import { Camera } from '../src/world/Camera';
import { World } from '../src/world/World';

function createWorld(): World {
  return new World(new Camera(480, 270), new Ship(Vector2.zero()));
}

function createSeededRandom(seed = 123456): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x100000000;
  };
}

describe('Value configurations', () => {
  it('exposes the expected default AsteroidValues and ShipValues', () => {
    expect(AsteroidValues.size).toBe(500);
    expect(AsteroidValues.pxPerSecond).toBe(100);
    expect(AsteroidValues.pixelTravelTime).toBe(0.5);
    expect(ShipValues.maxSpeed).toBe(150);
  });
});

describe('AsteroidGenerationSystem', () => {
  it('places the initial seed pixel at the exact center (0, 0) upon start', () => {
    const world = createWorld();
    const system = new AsteroidGenerationSystem(
      AsteroidValues,
      createSeededRandom(),
    );

    const asteroid = system.startGeneration(world);

    expect(world.asteroid).toBe(asteroid);
    expect(asteroid.settledPixels).toHaveLength(1);
    expect(asteroid.settledPixels[0]).toMatchObject({ x: 0, y: 0 });
    expect(asteroid.movingPixels).toHaveLength(0);
    expect(asteroid.isOccupied(0, 0)).toBe(true);
  });

  it('spawns pixels at 2x the current maximum radius and moves them to center in 0.5s', () => {
    const world = createWorld();
    const config: AsteroidConfig = {
      size: 500,
      pxPerSecond: 100,
      pixelTravelTime: 0.5,
      colors: [0x475569],
    };

    // Constant 0 => angle = 0 rad (+X axis)
    const system = new AsteroidGenerationSystem(config, () => 0);
    const asteroid = system.startGeneration(world);

    // Place an existing pixel at (-10, 0) so maxRadius = 10 => spawnDistance = 20
    asteroid.addSettledPixel(-10, 0, 0x475569);
    expect(asteroid.maxPixelDistance).toBe(10);
    expect(asteroid.getSpawnDistance()).toBe(20);

    // 0.01s at 100 px/s spawns exactly 1 pixel right at t = 0.01s (elapsed = 0)
    system.update(world, 0.01);
    expect(asteroid.movingPixels).toHaveLength(1);

    const moving = asteroid.movingPixels[0]!;
    expect(Math.hypot(moving.startX, moving.startY)).toBeCloseTo(20);
    expect(moving.x).toBeCloseTo(20);
    expect(moving.y).toBeCloseTo(0);

    // Pause further spawning so we can track this single pixel's 0.5s journey
    system.stopGeneration(world);

    // After 0.25s (half of 0.5s travel time), pixel is halfway at x = 10
    system.update(world, 0.25);
    expect(asteroid.movingPixels).toHaveLength(1);
    expect(moving.x).toBeCloseTo(10);
    expect(moving.y).toBeCloseTo(0);

    // Advance remaining 0.25s: pixel touches central pixel (0, 0) and locks permanently at (1, 0)
    system.update(world, 0.25);
    expect(asteroid.movingPixels).toHaveLength(0);
    expect(asteroid.isOccupied(1, 0)).toBe(true);
  });

  it('generates 100 pixels per second with multiple pixels moving simultaneously', () => {
    const world = createWorld();
    const system = new AsteroidGenerationSystem(
      AsteroidValues,
      createSeededRandom(42),
    );
    const asteroid = system.startGeneration(world);

    // Simulate 0.30s at 60 FPS (18 frames): multiple pixels are simultaneously in flight
    const dt = 1 / 60;
    for (let i = 0; i < 18; i++) {
      system.update(world, dt);
    }

    expect(asteroid.movingPixels.length).toBeGreaterThanOrEqual(8);

    // Simulate up to 1.0s total (60 frames total => 100 spawned + 1 initial center pixel = 101)
    for (let i = 18; i < 60; i++) {
      system.update(world, dt);
    }

    expect(asteroid.movingPixels.length).toBeGreaterThan(15);
    const totalPixels =
      asteroid.settledPixels.length + asteroid.movingPixels.length;
    expect(totalPixels).toBe(101);
  });

  it('stops spawning once the configured reference size is reached and handles successive restarts', () => {
    const world = createWorld();
    const smallConfig: AsteroidConfig = {
      size: 12, // targetRadius = 6 px
      pxPerSecond: 200,
      pixelTravelTime: 0.2,
      colors: [0x334155, 0x475569],
    };

    const system = new AsteroidGenerationSystem(
      smallConfig,
      createSeededRandom(99),
    );
    const firstAsteroid = system.startGeneration(world);

    for (let i = 0; i < 240; i++) {
      system.update(world, 1 / 60);
    }

    expect(firstAsteroid.isSpawning).toBe(false);
    expect(firstAsteroid.isGenerating).toBe(false);
    expect(firstAsteroid.movingPixels).toHaveLength(0);
    expect(firstAsteroid.maxPixelDistance).toBeGreaterThanOrEqual(6);

    // Clicking "Générer un astéroïde" again starts a clean new asteroid
    const secondAsteroid = system.startGeneration(world);
    expect(secondAsteroid.generationId).toBeGreaterThan(
      firstAsteroid.generationId,
    );
    expect(world.asteroid).toBe(secondAsteroid);
    expect(secondAsteroid.settledPixels).toHaveLength(1);
    expect(secondAsteroid.movingPixels).toHaveLength(0);
    expect(secondAsteroid.isGenerating).toBe(true);
  });
});
