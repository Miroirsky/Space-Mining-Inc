import { Asteroid } from '../entities/Asteroid';
import { Entity } from '../entities/Entity';
import { Ship } from '../entities/Ship';
import { Camera } from './Camera';

/**
 * Container for all active entities and world-level state (camera, player ship, active asteroid).
 */
export class World {
  public readonly camera: Camera;
  public readonly ship: Ship;
  public asteroid: Asteroid | null = null;
  private readonly entities = new Map<string, Entity>();

  constructor(camera: Camera, ship: Ship) {
    this.camera = camera;
    this.ship = ship;
    this.addEntity(ship);
  }

  public setAsteroid(asteroid: Asteroid | null): void {
    this.asteroid = asteroid;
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
