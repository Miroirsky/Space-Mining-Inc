import { Ship } from '../entities/Ship';
import { Renderer } from '../rendering/Renderer';
import { AsteroidGenerationSystem } from '../systems/AsteroidGenerationSystem';
import { InputSystem } from '../systems/InputSystem';
import { MovementSystem } from '../systems/MovementSystem';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { RenderSystem } from '../systems/RenderSystem';
import { Vector2 } from '../utils/Vector2';
import { Camera } from '../world/Camera';
import { World } from '../world/World';
import { GameLoop } from './GameLoop';

/**
 * Top-level game coordinator wiring systems, world state, renderer, and main loop.
 */
export class Game {
  private readonly renderer: Renderer;
  private readonly movementSystem: MovementSystem;
  private readonly physicsSystem: PhysicsSystem;
  private readonly asteroidGenerationSystem: AsteroidGenerationSystem;
  private readonly loop: GameLoop;

  private world: World | null = null;
  private inputSystem: InputSystem | null = null;
  private renderSystem: RenderSystem | null = null;
  private unsubscribeResize: (() => void) | null = null;

  constructor(containerElement: HTMLElement) {
    this.renderer = new Renderer(containerElement);
    this.movementSystem = new MovementSystem();
    this.physicsSystem = new PhysicsSystem();
    this.asteroidGenerationSystem = new AsteroidGenerationSystem();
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
    this.physicsSystem.update(this.world, dt);
    this.asteroidGenerationSystem.update(this.world, dt);
    this.renderSystem.update(this.world, inputState, dt);
  };
}
