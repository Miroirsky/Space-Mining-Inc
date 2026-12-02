import { describe, expect, it } from 'vitest';
import { AsteroidValues, type AsteroidConfig } from '../src/Value/Asteroids';
import { Asteroid, AsteroidState } from '../src/entities/Asteroid';
import { Ship } from '../src/entities/Ship';
import { AsteroidDestructionSystem } from '../src/systems/AsteroidDestructionSystem';
import { CollisionSystem } from '../src/systems/CollisionSystem';
import { PhysicsSystem } from '../src/systems/PhysicsSystem';
import { ResourceSystem } from '../src/systems/ResourceSystem';
import { Vector2 } from '../src/utils/Vector2';
import { Camera } from '../src/world/Camera';
import { World } from '../src/world/World';

function buildCircularAsteroid(
  radius: number,
  config: AsteroidConfig = AsteroidValues,
): Asteroid {
  const asteroid = new Asteroid(1, 500, Vector2.zero(), config);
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

describe('AsteroidDestructionSystem & ResourceSystem (Stone Harvesting)', () => {
  it('prevents any pixel destruction or Stone reward before PHYSICS_ACTIVE', () => {
    const asteroid = new Asteroid(1, 100);
    asteroid.addSettledPixel(0, 0, 0x475569);
    asteroid.addSettledPixel(1, 0, 0x475569);

    expect(asteroid.state).toBe(AsteroidState.GENERATING);
    expect(asteroid.removePixelsInRadius(0, 0, 5)).toBe(0);
    expect(asteroid.size).toBe(2);

    asteroid.transitionToCompressing();
    expect(asteroid.state).toBe(AsteroidState.COMPRESSING);
    expect(asteroid.removePixelsInRadius(0, 0, 5)).toBe(0);
    expect(asteroid.size).toBe(2);
  });

  it('destroys more pixels at higher relative impact speed than at low speed', () => {
    const camera = new Camera(480, 270);
    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();
    const destruction = new AsteroidDestructionSystem();

    // Slow impact (relative speed = 25 px/s)
    const slowAsteroid = buildCircularAsteroid(14);
    const initialSize = slowAsteroid.size;
    const slowShip = new Ship(new Vector2(-(slowAsteroid.radius + 7.2), 0));
    slowShip.velocity = new Vector2(25, 0);
    const slowWorld = new World(camera, slowShip);
    slowWorld.setAsteroid(slowAsteroid);

    // Fast impact (relative speed = 150 px/s)
    const fastAsteroid = buildCircularAsteroid(14);
    const fastShip = new Ship(new Vector2(-(fastAsteroid.radius + 7.2), 0));
    fastShip.velocity = new Vector2(150, 0);
    const fastWorld = new World(camera, fastShip);
    fastWorld.setAsteroid(fastAsteroid);

    let slowDestroyed = 0;
    let fastDestroyed = 0;

    for (let i = 0; i < 10; i++) {
      physics.update(slowWorld, 1 / 60);
      const slowImpact = collisions.update(slowWorld);
      slowDestroyed += destruction.applyImpact(
        slowWorld,
        slowImpact,
      ).destroyedPixels;

      physics.update(fastWorld, 1 / 60);
      const fastImpact = collisions.update(fastWorld);
      fastDestroyed += destruction.applyImpact(
        fastWorld,
        fastImpact,
      ).destroyedPixels;
    }

    expect(slowDestroyed).toBeGreaterThan(0);
    expect(fastDestroyed).toBeGreaterThan(slowDestroyed * 3);
    expect(slowAsteroid.size).toBe(initialSize - slowDestroyed);
    expect(fastAsteroid.size).toBe(initialSize - fastDestroyed);
  });

  it('computes impact power from relative velocity rather than absolute ship speed alone', () => {
    const camera = new Camera(480, 270);
    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();
    const destruction = new AsteroidDestructionSystem();

    // Case A: Ship at +80 px/s chasing an asteroid receding at +65 px/s -> gentle relative 15 px/s
    const recedingAsteroid = buildCircularAsteroid(12);
    recedingAsteroid.velocity = new Vector2(65, 0);
    const chasingShip = new Ship(
      new Vector2(-(recedingAsteroid.radius + 7.4), 0),
    );
    chasingShip.velocity = new Vector2(80, 0);
    const worldChasing = new World(camera, chasingShip);
    worldChasing.setAsteroid(recedingAsteroid);

    // Case B: Ship at SAME absolute +80 px/s meeting an oncoming asteroid at -65 px/s -> violent relative 145 px/s
    const oncomingAsteroid = buildCircularAsteroid(12);
    oncomingAsteroid.velocity = new Vector2(-65, 0);
    const headOnShip = new Ship(
      new Vector2(-(oncomingAsteroid.radius + 7.4), 0),
    );
    headOnShip.velocity = new Vector2(80, 0);
    const worldHeadOn = new World(camera, headOnShip);
    worldHeadOn.setAsteroid(oncomingAsteroid);

    let chasingDestroyed = 0;
    let headOnDestroyed = 0;

    for (let i = 0; i < 10; i++) {
      physics.update(worldChasing, 1 / 60);
      chasingDestroyed += destruction.applyImpact(
        worldChasing,
        collisions.update(worldChasing),
      ).destroyedPixels;

      physics.update(worldHeadOn, 1 / 60);
      headOnDestroyed += destruction.applyImpact(
        worldHeadOn,
        collisions.update(worldHeadOn),
      ).destroyedPixels;
    }

    expect(headOnDestroyed).toBeGreaterThan(chasingDestroyed * 4);
  });

  it('centers destruction on the impact point, shrinks mass/size, and awards exact 1 Stone per destroyed pixel without duplicates', () => {
    const camera = new Camera(480, 270);
    const asteroid = buildCircularAsteroid(10);
    const initialPixels = asteroid.size;
    const initialMass = asteroid.mass;

    // Strike strictly on the left (-X) side near (-10, 0)
    const ship = new Ship(new Vector2(-17.4, 0));
    ship.velocity = new Vector2(110, 0);
    const world = new World(camera, ship);
    world.setAsteroid(asteroid);

    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();
    const destruction = new AsteroidDestructionSystem();
    const resources = new ResourceSystem();

    let notifiedStone = 0;
    resources.onChange((snapshot) => {
      notifiedStone = snapshot.stone;
    });

    physics.update(world, 1 / 60);
    const impact = collisions.update(world);
    expect(impact).not.toBeNull();
    expect(impact!.localImpactPoint.x).toBeLessThan(-7);

    const result = destruction.applyImpact(world, impact);
    const gainedStone = resources.rewardDestroyedPixels(result.destroyedPixels);

    expect(result.destroyedPixels).toBeGreaterThan(5);
    expect(gainedStone).toBe(result.destroyedPixels);
    expect(resources.getStone()).toBe(result.destroyedPixels);
    expect(notifiedStone).toBe(result.destroyedPixels);

    // Destroyed pixels vanished on the left (-10, 0), while opposite side (+10, 0) remains intact
    expect(asteroid.isOccupied(-10, 0)).toBe(false);
    expect(asteroid.isOccupied(10, 0)).toBe(true);

    // Remaining pixel count and physical mass decreased accordingly, staying in PHYSICS_ACTIVE
    expect(asteroid.size).toBe(initialPixels - result.destroyedPixels);
    expect(asteroid.mass).toBeLessThan(initialMass);
    expect(asteroid.state).toBe(AsteroidState.PHYSICS_ACTIVE);

    // Attempting to destroy the exact same crater a second time yields 0 pixels and 0 Stone
    const repeatDestroyed = asteroid.removePixelsInRadius(
      impact!.localImpactPoint.x,
      impact!.localImpactPoint.y,
      result.craterRadius,
    );
    expect(repeatDestroyed).toBe(0);
    expect(resources.rewardDestroyedPixels(repeatDestroyed)).toBe(0);
    expect(resources.getStone()).toBe(result.destroyedPixels);
  });

  it('awards exact 25 Stone when 25 pixels are destroyed and removes asteroid when 0 pixels remain', () => {
    const resources = new ResourceSystem();
    expect(resources.rewardDestroyedPixels(25)).toBe(25);
    expect(resources.getStone()).toBe(25);

    const smallAsteroid = buildCircularAsteroid(2); // ~13 pixels
    const ship = new Ship(new Vector2(-9.5, 0));
    ship.velocity = new Vector2(150, 0);
    const world = new World(new Camera(480, 270), ship);
    world.setAsteroid(smallAsteroid);

    const totalSmallPixels = smallAsteroid.size;
    const physics = new PhysicsSystem();
    const collisions = new CollisionSystem();
    const destruction = new AsteroidDestructionSystem();

    physics.update(world, 1 / 60);
    const impact = collisions.update(world);
    const res = destruction.applyImpact(world, impact);
    resources.rewardDestroyedPixels(res.destroyedPixels);

    expect(res.destroyedPixels).toBe(totalSmallPixels);
    expect(smallAsteroid.size).toBe(0);
    expect(world.asteroid).toBeNull();
    expect(resources.getStone()).toBe(25 + totalSmallPixels);
  });
});
