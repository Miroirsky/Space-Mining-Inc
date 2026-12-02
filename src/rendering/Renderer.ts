import { Application, Container, TextureStyle } from 'pixi.js';
import { GameConfig, type DisplayConfig } from '../core/GameConfig';
import { Vector2 } from '../utils/Vector2';

export interface ViewportMetrics {
  readonly internalWidth: number;
  readonly internalHeight: number;
  readonly pixelScale: number;
}

export type ResizeListener = (metrics: ViewportMetrics) => void;

/**
 * Owns the PixiJS Application, scene graph layers, and integer pixel-perfect
 * viewport scaling. Contains zero game or physics rules.
 */
export class Renderer {
  public readonly app: Application;
  public readonly backgroundLayer = new Container();
  public readonly worldLayer = new Container();
  public readonly overlayLayer = new Container();

  private readonly containerElement: HTMLElement;
  private readonly config: DisplayConfig;
  private readonly resizeListeners = new Set<ResizeListener>();

  private metrics: ViewportMetrics = {
    internalWidth: GameConfig.display.referenceWidth,
    internalHeight: GameConfig.display.referenceHeight,
    pixelScale: 1,
  };

  private initialized = false;

  constructor(
    containerElement: HTMLElement,
    config: DisplayConfig = GameConfig.display,
  ) {
    this.containerElement = containerElement;
    this.config = config;
    this.app = new Application();
  }

  public async init(): Promise<ViewportMetrics> {
    // Enforce nearest-neighbor sampling globally for all pixel-art textures.
    TextureStyle.defaultOptions.scaleMode = 'nearest';

    this.metrics = this.computeViewportMetrics(
      window.innerWidth,
      window.innerHeight,
    );

    await this.app.init({
      width: this.metrics.internalWidth,
      height: this.metrics.internalHeight,
      backgroundColor: this.config.backgroundColor,
      antialias: false,
      roundPixels: true,
      resolution: 1,
      autoDensity: false,
      autoStart: false,
       sharedTicker: false,
    });

    this.app.stage.addChild(
      this.backgroundLayer,
      this.worldLayer,
      this.overlayLayer,
    );

    const canvas = this.app.canvas;
    canvas.classList.add('game-canvas');
    this.applyCanvasCssScale(this.metrics);
    this.containerElement.appendChild(canvas);

    window.addEventListener('resize', this.handleWindowResize);
    this.initialized = true;

    return this.metrics;
  }

  public getCanvas(): HTMLCanvasElement {
    return this.app.canvas;
  }

  public getMetrics(): ViewportMetrics {
    return this.metrics;
  }

  public onResize(listener: ResizeListener): () => void {
    this.resizeListeners.add(listener);
    return () => {
      this.resizeListeners.delete(listener);
    };
  }

  /**
   * Maps browser client coordinates (CSS pixels) into internal virtual screen pixels.
   */
  public clientToVirtualScreen = (clientX: number, clientY: number): Vector2 => {
    const rect = this.app.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) {
      return new Vector2(
        this.metrics.internalWidth * 0.5,
        this.metrics.internalHeight * 0.5,
      );
    }

    const virtualX =
      ((clientX - rect.left) / rect.width) * this.metrics.internalWidth;
    const virtualY =
      ((clientY - rect.top) / rect.height) * this.metrics.internalHeight;

    return new Vector2(virtualX, virtualY);
  };

  public renderFrame(): void {
    if (!this.initialized) {
      return;
    }
    this.app.renderer.render(this.app.stage);
  }

  public destroy(): void {
    window.removeEventListener('resize', this.handleWindowResize);
    this.resizeListeners.clear();

    if (this.initialized) {
      this.app.destroy(true, { children: true });
      this.initialized = false;
    }
  }

  private readonly handleWindowResize = (): void => {
    if (!this.initialized) {
      return;
    }

    this.metrics = this.computeViewportMetrics(
      window.innerWidth,
      window.innerHeight,
    );
    this.app.renderer.resize(
      this.metrics.internalWidth,
      this.metrics.internalHeight,
    );
    this.applyCanvasCssScale(this.metrics);

    for (const listener of this.resizeListeners) {
      listener(this.metrics);
    }
  };

  /**
   * Computes an integer pixel scale factor from the configured reference resolution
   * so every internal pixel maps to an exact N x N block of CSS pixels.
   */
  private computeViewportMetrics(
    viewportWidth: number,
    viewportHeight: number,
  ): ViewportMetrics {
    const safeWidth = Math.max(1, viewportWidth);
    const safeHeight = Math.max(1, viewportHeight);

    const rawScale = Math.min(
      safeWidth / this.config.referenceWidth,
      safeHeight / this.config.referenceHeight,
    );

    const clampedScale = Math.max(
      this.config.minPixelScale,
      Math.min(this.config.maxPixelScale, Math.max(1, Math.round(rawScale))),
    );

    const internalWidth = Math.max(1, Math.ceil(safeWidth / clampedScale));
    const internalHeight = Math.max(1, Math.ceil(safeHeight / clampedScale));

    return {
      internalWidth,
      internalHeight,
      pixelScale: clampedScale,
    };
  }

  private applyCanvasCssScale(metrics: ViewportMetrics): void {
    const canvas = this.app.canvas;
    canvas.style.width = `${metrics.internalWidth * metrics.pixelScale}px`;
    canvas.style.height = `${metrics.internalHeight * metrics.pixelScale}px`;
  }
}
