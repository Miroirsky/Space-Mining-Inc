import { describe, expect, it } from 'vitest';
import { AsteroidValues, type AsteroidConfig } from '../src/Value/Asteroids';
import { ShipValues } from '../src/Value/Ship';
import { AsteroidState } from '../src/entities/Asteroid';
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

const referenceGenConfig: AsteroidConfig = {
  ...AsteroidValues,
  pixelCount: 1000,
  pxPerSecond: 100,
  pixelTravelTime: 0.5,
};

describe('Value configurations', () => {
  it('exposes valid configurable AsteroidValues (pixelCount-based) and ShipValues', () => {
    expect(AsteroidValues.pixelCount).toBeGreaterThan(0);
    expect(AsteroidValues.pxPerSecond).toBeGreaterThan(0);
    expect(AsteroidValues.pixelTravelTime).toBeGreaterThan(0);
    expect(AsteroidValues.stonePerPixel).toBe(1);
    expect(ShipValues.maxSpeed).toBe(150);
  });
});

describe('AsteroidGenerationSystem (Pixel-count sizing)', () => {
  it('places the initial seed pixel at (0, 0) with size === 1 in GENERATING state', () => {
    const world = createWorld();
    const system = new AsteroidGenerationSystem(
      referenceGenConfig,
      createSeededRandom(),
    );

    const asteroid = system.startGeneration(world);

    expect(world.asteroid).toBe(asteroid);
    expect(asteroid.state).toBe(AsteroidState.GENERATING);
    expect(asteroid.size).toBe(1);
    expect(asteroid.pixelCount).toBe(1);
    expect(asteroid.settledPixels[0]).toMatchObject({ x: 0, y: 0 });
    expect(asteroid.movingPixels).toHaveLength(0);
    expect(asteroid.isOccupied(0, 0)).toBe(true);
  });

  it('spawns pixels at 2x the current maximum radius and moves them to center in 0.5s', () => {
    const world = createWorld();
    const system = new AsteroidGenerationSystem(referenceGenConfig, () => 0);
    const asteroid = system.startGeneration(world);

    asteroid.addSettledPixel(-10, 0, 0x475569);
    expect(asteroid.size).toBe(2);
    expect(asteroid.maxPixelDistance).toBe(10);
    expect(asteroid.getSpawnDistance()).toBe(20);

    system.update(world, 0.01);
    expect(asteroid.movingPixels).toHaveLength(1);

    const moving = asteroid.movingPixels[0]!;
    expect(Math.hypot(moving.startX, moving.startY)).toBeCloseTo(20);

    system.stopGeneration(world);
    expect(asteroid.state).toBe(AsteroidState.GENERATING);

    // Halfway after 0.25s
    system.update(world, 0.25);
    expect(asteroid.movingPixels).toHaveLength(1);
    expect(moving.x).toBeCloseTo(10);

    // Settles after remaining 0.25s and transitions to COMPRESSING
    system.update(world, 0.25);
    expect(asteroid.movingPixels).toHaveLength(0);
    expect(asteroid.isOccupied(1, 0)).toBe(true);
    expect(asteroid.size).toBe(3);
    expect(asteroid.state).toBe(AsteroidState.COMPRESSING);
  });

  it('generates 100 pixels per second with multiple pixels moving simultaneously', () => {
    const world = createWorld();
    const system = new AsteroidGenerationSystem(
      referenceGenConfig,
      createSeededRandom(42),
    );
    const asteroid = system.startGeneration(world);

    const dt = 1 / 60;
    for (let i = 0; i < 18; i++) {
      system.update(world, dt);
    }

    expect(asteroid.movingPixels.length).toBeGreaterThanOrEqual(8);

    for (let i = 18; i < 60; i++) {
      system.update(world, dt);
    }

    expect(asteroid.movingPixels.length).toBeGreaterThan(15);
    const totalPixels = asteroid.size + asteroid.movingPixels.length;
    expect(totalPixels).toBe(101);
  });

  it('determines final asteroid size strictly from generated pixelCount without a fixed 500px box', () => {
    const world = createWorld();
    const customConfig: AsteroidConfig = {
      ...AsteroidValues,
      pixelCount: 85,
      pxPerSecond: 500,
      pixelTravelTime: 0.1,
    };

    const system = new AsteroidGenerationSystem(
      customConfig,
      createSeededRandom(99),
    );
    const firstAsteroid = system.startGeneration(world);

    for (let i = 0; i < 120; i++) {
      system.update(world, 1 / 60);
    }

    // Exact 85 pixels compose the final asteroid
    expect(firstAsteroid.size).toBe(85);
    expect(firstAsteroid.state).toBe(AsteroidState.COMPRESSING);

    // Calling startGeneration again adds a second independent asteroid concurrently
    const secondAsteroid = system.startGeneration(world);
    expect(secondAsteroid.generationId).toBeGreaterThan(
      firstAsteroid.generationId,
    );
    expect(world.asteroids.count).toBe(2);
    expect(secondAsteroid.size).toBe(1);
    expect(secondAsteroid.state).toBe(AsteroidState.GENERATING);
  });
});
