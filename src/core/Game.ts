import { Ship } from '../entities/Ship';
import { Renderer } from '../rendering/Renderer';
import { AsteroidCompressionSystem } from '../systems/AsteroidCompressionSystem';
import { AsteroidDestructionSystem } from '../systems/AsteroidDestructionSystem';
import { AsteroidGenerationSystem } from '../systems/AsteroidGenerationSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { InputSystem } from '../systems/InputSystem';
import { MovementSystem } from '../systems/MovementSystem';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { RenderSystem } from '../systems/RenderSystem';
import { ResourceSystem } from '../systems/ResourceSystem';
import { Vector2 } from '../utils/Vector2';
import { Camera } from '../world/Camera';
import { World } from '../world/World';
import { GameLoop } from './GameLoop';

/**
 * Top-level game coordinator wiring systems, world state, resources, renderer, and main loop.
 */
export class Game {
  public readonly resources: ResourceSystem;

  private readonly renderer: Renderer;
  private readonly movementSystem: MovementSystem;
  private readonly asteroidGenerationSystem: AsteroidGenerationSystem;
  private readonly asteroidCompressionSystem: AsteroidCompressionSystem;
  private readonly physicsSystem: PhysicsSystem;
  private readonly collisionSystem: CollisionSystem;
  private readonly asteroidDestructionSystem: AsteroidDestructionSystem;
  private readonly loop: GameLoop;

  private world: World | null = null;
  private inputSystem: InputSystem | null = null;
  private renderSystem: RenderSystem | null = null;
  private unsubscribeResize: (() => void) | null = null;

  constructor(containerElement: HTMLElement) {
    this.renderer = new Renderer(containerElement);
    this.resources = new ResourceSystem();
    this.movementSystem = new MovementSystem();
    this.asteroidGenerationSystem = new AsteroidGenerationSystem();
    this.asteroidCompressionSystem = new AsteroidCompressionSystem();
    this.physicsSystem = new PhysicsSystem();
    this.collisionSystem = new CollisionSystem();
    this.asteroidDestructionSystem = new AsteroidDestructionSystem();
    this.loop = new GameLoop(this.tick);
  }

  public async start(): Promise<void> {
    const metrics = await this.renderer.init();

    const camera = new Camera(metrics.internalWidth, metrics.internalHeight);
    const ship = new Ship(Vector2.zero());
    this.world = new World(camera, ship);

    const defaultAimPoint = new Vector2(
      metrics.internalWidth * 0.5,
      metrics.internalHeight * 0.25,
    );

    this.inputSystem = new InputSystem(
      this.renderer.getCanvas(),
      this.renderer.clientToVirtualScreen,
      defaultAimPoint,
    );

    this.renderSystem = new RenderSystem(this.renderer);

    this.unsubscribeResize = this.renderer.onResize((nextMetrics) => {
      camera.setViewportSize(
        nextMetrics.internalWidth,
        nextMetrics.internalHeight,
      );
      this.inputSystem?.setDefaultPointerPosition(
        new Vector2(
          nextMetrics.internalWidth * 0.5,
          nextMetrics.internalHeight * 0.25,
        ),
      );

      // Immediately render a frame on resize so there is never visual flicker.
      if (this.world && this.inputSystem && this.renderSystem) {
        this.renderSystem.update(
          this.world,
          this.inputSystem.getState(),
          0,
        );
      }
    });

    // Render initial frame before the first rAF tick arrives.
    this.renderSystem.update(this.world, this.inputSystem.getState(), 0);
    this.loop.start();
  }

  /**
   * Starts or restarts procedural asteroid generation at the center of the world (0, 0).
   */
  public generateAsteroid(): void {
    if (!this.world) {
      return;
    }
    this.asteroidGenerationSystem.startGeneration(this.world, Vector2.zero());
  }

  public destroy(): void {
    this.loop.stop();

    if (this.unsubscribeResize) {
      this.unsubscribeResize();
      this.unsubscribeResize = null;
    }

    this.resources.clearListeners();

    this.inputSystem?.destroy();
    this.inputSystem = null;

    this.renderSystem?.destroy();
    this.renderSystem = null;

    this.renderer.destroy();
    this.world = null;
  }

  private readonly tick = (dt: number): void => {
    if (!this.world || !this.inputSystem || !this.renderSystem) {
      return;
    }

    const inputState = this.inputSystem.getState();

    this.movementSystem.update(this.world, inputState, dt);
    this.asteroidGenerationSystem.update(this.world, dt);
    this.asteroidCompressionSystem.update(this.world);
    this.physicsSystem.update(this.world, dt);

    const impact = this.collisionSystem.update(this.world);
    if (impact) {
      const destruction = this.asteroidDestructionSystem.applyImpact(
        this.world,
        impact,
      );
      if (destruction.destroyedPixels > 0) {
        this.resources.rewardDestroyedPixels(destruction.destroyedPixels);
      }
    }

    this.renderSystem.update(this.world, inputState, dt);
  };
}
