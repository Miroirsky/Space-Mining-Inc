import { Asteroid } from '../entities/Asteroid';
import { Entity } from '../entities/Entity';
import { Ship } from '../entities/Ship';
import { AsteroidManager } from './AsteroidManager';
import { Camera } from './Camera';

/**
 * Container for all active entities and world-level state (camera, player ship, AsteroidManager).
 */
export class World {
  public readonly camera: Camera;
  public readonly ship: Ship;
  public readonly asteroids = new AsteroidManager();
  private readonly entities = new Map<string, Entity>();

  constructor(camera: Camera, ship: Ship) {
    this.camera = camera;
    this.ship = ship;
    this.addEntity(ship);
  }

  /**
   * Convenience getter returning the primary active asteroid (or `null` if none exist).
   * Multi-asteroid systems iterate over `world.asteroids.getAll()`.
   */
  public get asteroid(): Asteroid | null {
    return this.asteroids.getPrimary();
  }

  /**
   * Replaces or clears the asteroid list with a single asteroid (or clears when `null`).
   * For adding multiple concurrent asteroids without replacing existing ones, use `world.asteroids.add(...)`.
   */
  public setAsteroid(asteroid: Asteroid | null): void {
    this.asteroids.clear();
    if (asteroid) {
      this.asteroids.add(asteroid);
    }
  }

  public addEntity(entity: Entity): void {
    this.entities.set(entity.id, entity);
  }

  public removeEntity(id: string): boolean {
    return this.entities.delete(id);
  }

  public getEntity(id: string): Entity | undefined {
    return this.entities.get(id);
  }

  public getEntities(): IterableIterator<Entity> {
    return this.entities.values();
  }
}
