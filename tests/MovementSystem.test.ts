import { describe, expect, it } from 'vitest';
import { Ship } from '../src/entities/Ship';
import { MovementSystem } from '../src/systems/MovementSystem';
import { PhysicsSystem } from '../src/systems/PhysicsSystem';
import { shortestAngleDelta, Vector2 } from '../src/utils/Vector2';
import { Camera } from '../src/world/Camera';
import { World } from '../src/world/World';

function createTestSimulation() {
  const camera = new Camera(480, 270);
  const ship = new Ship(Vector2.zero());
  const world = new World(camera, ship);
  const movement = new MovementSystem();
  const physics = new PhysicsSystem();

  return { camera, ship, world, movement, physics };
}

describe('MovementSystem & PhysicsSystem', () => {
  it('places the ship at the center of the viewport initially', () => {
    const { camera, ship } = createTestSimulation();
    const screenPos = camera.worldToScreen(ship.position);
    expect(screenPos.x).toBe(240);
    expect(screenPos.y).toBe(135);
  });

  it('smoothly rotates the ship toward the cursor without moving when click is not held', () => {
    const { ship, movement, physics } = createTestSimulation();
    ship.rotation = 0; // Facing right (+X)

    const target = new Vector2(0, 100); // Straight down (+Y, PI/2)
    const dt = 1 / 60;

    // Single frame: rotates partially, does not snap instantaneously
    movement.updateShip(ship, { targetWorldPosition: target, isThrusting: false }, dt);
    physics.integrateEntity(ship, dt);

    expect(ship.rotation).toBeGreaterThan(0);
    expect(ship.rotation).toBeLessThan(Math.PI / 2);
    expect(ship.position.length()).toBe(0);
    expect(ship.velocity.length()).toBe(0);

    // After 0.6s of tracking, ship aligns closely with +PI/2
    for (let i = 0; i < 36; i++) {
      movement.updateShip(ship, { targetWorldPosition: target, isThrusting: false }, dt);
      physics.integrateEntity(ship, dt);
    }

    expect(Math.abs(shortestAngleDelta(ship.rotation, Math.PI / 2))).toBeLessThan(0.02);
    expect(ship.position.length()).toBe(0);
  });

  it('accelerates progressively toward cursor on left-click and respects maxSpeed', () => {
    const { ship, movement, physics } = createTestSimulation();
    ship.rotation = 0;
    const farTarget = new Vector2(2000, 0);
    const dt = 1 / 60;

    movement.updateShip(
      ship,
      { targetWorldPosition: farTarget, isThrusting: true },
      dt,
    );
    physics.integrateEntity(ship, dt);

    // Non-instantaneous movement: first frame gains small positive velocity
    const firstFrameSpeed = ship.velocity.length();
    expect(firstFrameSpeed).toBeGreaterThan(0);
    expect(firstFrameSpeed).toBeLessThan(ship.maxSpeed * 0.2);

    // Sustained thrust builds speed smoothly without ever exceeding maxSpeed
    for (let i = 0; i < 180; i++) {
      movement.updateShip(
        ship,
        { targetWorldPosition: farTarget, isThrusting: true },
        dt,
      );
      physics.integrateEntity(ship, dt);
      expect(ship.velocity.length()).toBeLessThanOrEqual(ship.maxSpeed + 1e-6);
    }

    expect(ship.position.x).toBeGreaterThan(150);
    expect(ship.velocity.length()).toBeGreaterThan(ship.maxSpeed * 0.9);
  });

  it('exhibits inertia and progressive braking when thrust is released', () => {
    const { ship, movement, physics } = createTestSimulation();
    ship.rotation = 0;
    ship.velocity = new Vector2(120, 0);
    const target = new Vector2(500, 0);
    const dt = 1 / 60;

    // Release click: ship continues moving forward (inertia) while decelerating
    movement.updateShip(
      ship,
      { targetWorldPosition: target, isThrusting: false },
      dt,
    );
    physics.integrateEntity(ship, dt);

    expect(ship.position.x).toBeGreaterThan(0);
    expect(ship.velocity.x).toBeGreaterThan(90);
    expect(ship.velocity.x).toBeLessThan(120);

    // Eventually comes cleanly to rest
    for (let i = 0; i < 120; i++) {
      movement.updateShip(
        ship,
        { targetWorldPosition: target, isThrusting: false },
        dt,
      );
      physics.integrateEntity(ship, dt);
    }

    expect(ship.velocity.length()).toBe(0);
  });

  it('settles smoothly at the cursor when holding left-click on a stationary point', () => {
    const { ship, movement, physics } = createTestSimulation();
    ship.rotation = 0;
    const target = new Vector2(120, 0);
    const dt = 1 / 60;

    for (let i = 0; i < 240; i++) {
      movement.updateShip(
        ship,
        { targetWorldPosition: target, isThrusting: true },
        dt,
      );
      physics.integrateEntity(ship, dt);
    }

    expect(ship.position.distanceTo(target)).toBeLessThanOrEqual(
      ship.arrivalStopRadius + 1,
    );
    expect(ship.velocity.length()).toBe(0);
  });

  it('produces framerate-independent motion across 30 FPS and 120 FPS', () => {
    const sim30 = createTestSimulation();
    const sim120 = createTestSimulation();

    sim30.ship.rotation = 0;
    sim120.ship.rotation = 0;

    const target = new Vector2(600, 250);

    // Simulate 1.0 second at 30 Hz
    for (let i = 0; i < 30; i++) {
      const dt = 1 / 30;
      sim30.movement.updateShip(
        sim30.ship,
        { targetWorldPosition: target, isThrusting: true },
        dt,
      );
      sim30.physics.integrateEntity(sim30.ship, dt);
    }

    // Simulate 1.0 second at 120 Hz
    for (let i = 0; i < 120; i++) {
      const dt = 1 / 120;
      sim120.movement.updateShip(
        sim120.ship,
        { targetWorldPosition: target, isThrusting: true },
        dt,
      );
      sim120.physics.integrateEntity(sim120.ship, dt);
    }

    expect(
      Math.abs(shortestAngleDelta(sim30.ship.rotation, sim120.ship.rotation)),
    ).toBeLessThan(0.03);
    expect(sim30.ship.position.distanceTo(sim120.ship.position)).toBeLessThan(3);
  });
});
