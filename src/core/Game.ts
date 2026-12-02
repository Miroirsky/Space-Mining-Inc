import { AsteroidValues } from '../Value/Asteroids';
import { UpgradeId } from '../Value/Upgrades';
import { Ship } from '../entities/Ship';
import { Renderer } from '../rendering/Renderer';
import { AsteroidCollisionSystem } from '../systems/AsteroidCollisionSystem';
import { AsteroidCompressionSystem } from '../systems/AsteroidCompressionSystem';
import { AsteroidDestructionSystem } from '../systems/AsteroidDestructionSystem';
import { AsteroidFragmentationSystem } from '../systems/AsteroidFragmentationSystem';
import { AsteroidGenerationSystem } from '../systems/AsteroidGenerationSystem';
import { CollisionSystem } from '../systems/CollisionSystem';
import { ExplosionSystem } from '../systems/ExplosionSystem';
import { InputSystem } from '../systems/InputSystem';
import { MovementSystem } from '../systems/MovementSystem';
import { PhysicsSystem } from '../systems/PhysicsSystem';
import { RenderSystem } from '../systems/RenderSystem';
import { ResourceSystem } from '../systems/ResourceSystem';
import { UpgradeSystem } from '../systems/UpgradeSystem';
import { Vector2 } from '../utils/Vector2';
import { Camera } from '../world/Camera';
import { World } from '../world/World';
import { GameLoop } from './GameLoop';

/**
 * Top-level game coordinator wiring systems, world state, resources, upgrades, renderer, and main loop.
 */
export class Game {
  public readonly resources: ResourceSystem;
  public readonly upgrades: UpgradeSystem;

  private readonly renderer: Renderer;
  private readonly movementSystem: MovementSystem;
  private readonly asteroidGenerationSystem: AsteroidGenerationSystem;
  private readonly asteroidCompressionSystem: AsteroidCompressionSystem;
  private readonly physicsSystem: PhysicsSystem;
  private readonly collisionSystem: CollisionSystem;
  private readonly asteroidDestructionSystem: AsteroidDestructionSystem;
  private readonly asteroidFragmentationSystem: AsteroidFragmentationSystem;
  private readonly asteroidCollisionSystem: AsteroidCollisionSystem;
  private readonly explosionSystem: ExplosionSystem;
  private readonly loop: GameLoop;

  private world: World | null = null;
  private inputSystem: InputSystem | null = null;
  private renderSystem: RenderSystem | null = null;
  private unsubscribeResize: (() => void) | null = null;
  private unsubscribeUpgrades: (() => void) | null = null;

  constructor(containerElement: HTMLElement) {
    this.renderer = new Renderer(containerElement);
    this.resources = new ResourceSystem();
    this.upgrades = new UpgradeSystem(this.resources);
    this.movementSystem = new MovementSystem();
    this.asteroidGenerationSystem = new AsteroidGenerationSystem();
    this.asteroidCompressionSystem = new AsteroidCompressionSystem();
    this.physicsSystem = new PhysicsSystem();
    this.collisionSystem = new CollisionSystem();
    this.asteroidDestructionSystem = new AsteroidDestructionSystem();
    this.asteroidFragmentationSystem = new AsteroidFragmentationSystem();
    this.asteroidCollisionSystem = new AsteroidCollisionSystem();
    this.explosionSystem = new ExplosionSystem();
    this.loop = new GameLoop(this.tick);

    this.unsubscribeUpgrades = this.upgrades.onChange(() => {
      this.applyActiveUpgradeMultipliers();
    });
  }

  public async start(): Promise<void> {
    const metrics = await this.renderer.init();

    const camera = new Camera(metrics.internalWidth, metrics.internalHeight);
    const ship = new Ship(Vector2.zero());
    this.world = new World(camera, ship);
    this.applyActiveUpgradeMultipliers();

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

      if (this.world && this.inputSystem && this.renderSystem) {
        this.renderSystem.update(
          this.world,
          this.inputSystem.getState(),
          0,
          this.explosionSystem.getParticles(),
        );
      }
    });

    this.renderSystem.update(this.world, this.inputSystem.getState(), 0);
    this.loop.start();
  }

  /**
   * Spawns a new independent procedural asteroid without removing existing asteroids.
   */
  public generateAsteroid(): void {
    if (!this.world) {
      return;
    }
    this.asteroidGenerationSystem.startGeneration(this.world);
  }

  public destroy(): void {
    this.loop.stop();

    if (this.unsubscribeResize) {
      this.unsubscribeResize();
      this.unsubscribeResize = null;
    }

    if (this.unsubscribeUpgrades) {
      this.unsubscribeUpgrades();
      this.unsubscribeUpgrades = null;
    }

    this.upgrades.destroy();
    this.resources.clearListeners();
    this.explosionSystem.clear();

    this.inputSystem?.destroy();
    this.inputSystem = null;

    this.renderSystem?.destroy();
    this.renderSystem = null;

    this.renderer.destroy();
    this.world = null;
  }

  /**
   * Immediately propagates active upgrade multipliers to Ship speed, Impact damage, and Stone gain.
   */
  private applyActiveUpgradeMultipliers(): void {
    const damageMult = this.upgrades.getMultiplier(UpgradeId.DAMAGE);
    const speedMult = this.upgrades.getMultiplier(UpgradeId.SPEED);
    const stoneMult = this.upgrades.getMultiplier(UpgradeId.STONE_GAIN);

    this.asteroidDestructionSystem.setDamageMultiplier(damageMult);
    this.resources.setStoneGainMultiplier(stoneMult);
    this.world?.ship.applySpeedMultiplier(speedMult);
  }

  private readonly tick = (dt: number): void => {
    if (!this.world || !this.inputSystem || !this.renderSystem) {
      return;
    }

    const inputState = this.inputSystem.getState();

    // 1. Ship steering, multi-asteroid generation, harmonic compaction, and Newtonian integration.
    this.movementSystem.update(this.world, inputState, dt);
    this.asteroidGenerationSystem.update(this.world, dt);
    this.asteroidCompressionSystem.update(this.world);
    this.physicsSystem.update(this.world, dt);

    // 2. Ship <-> Asteroid impacts: strong recoil, pixel-art explosions, destruction, Stone & splitting.
    const shipImpacts = this.collisionSystem.updateAll(this.world, dt);
    for (let i = 0; i < shipImpacts.length; i++) {
      const impact = shipImpacts[i]!;
      this.explosionSystem.spawnImpactExplosion(
        impact.worldImpactPoint,
        impact.normal,
        impact.relativeImpactSpeed,
        AsteroidValues.referenceMaxImpactSpeed,
      );

      const destruction = this.asteroidDestructionSystem.applyImpact(
        this.world,
        impact,
      );
      if (destruction.destroyedPixels > 0) {
        this.resources.rewardDestroyedPixels(destruction.destroyedPixels);
      }

      const splitFragments =
        this.asteroidFragmentationSystem.evaluateAfterImpact(
          this.world,
          impact,
        );
      if (splitFragments) {
        this.explosionSystem.spawnImpactExplosion(
          impact.worldImpactPoint,
          impact.normal.scale(-1),
          impact.relativeImpactSpeed * 0.65,
          AsteroidValues.referenceMaxImpactSpeed,
        );
      }
    }

    // 3. Inter-asteroid collisions: fusion into compact clusters or violent mutual destruction.
    const interEvents = this.asteroidCollisionSystem.update(this.world);
    let anyMerged = false;

    for (let i = 0; i < interEvents.length; i++) {
      const ev = interEvents[i]!;
      if (ev.type === 'destroyed') {
        if (ev.destroyedPixels > 0) {
          this.resources.rewardDestroyedPixels(ev.destroyedPixels);
        }
        this.explosionSystem.spawnImpactExplosion(
          ev.worldPoint,
          ev.normal,
          ev.relativeImpactSpeed,
          AsteroidValues.interAsteroidMaxDestructionSpeed,
        );
        this.explosionSystem.spawnImpactExplosion(
          ev.worldPoint,
          ev.normal.scale(-1),
          ev.relativeImpactSpeed,
          AsteroidValues.interAsteroidMaxDestructionSpeed,
        );
      } else if (ev.type === 'merged') {
        anyMerged = true;
        this.explosionSystem.spawnImpactExplosion(
          ev.worldPoint,
          ev.normal,
          ev.relativeImpactSpeed * 0.45,
          AsteroidValues.referenceMaxImpactSpeed,
        );
      }
    }

    if (anyMerged) {
      this.asteroidCompressionSystem.update(this.world);
    }

    // 4. Advance pixel-art explosion particles and render frame.
    this.explosionSystem.update(dt);
    this.renderSystem.update(
      this.world,
      inputState,
      dt,
      this.explosionSystem.getParticles(),
    );
  };
}
