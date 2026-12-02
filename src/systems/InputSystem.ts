import { Vector2 } from '../utils/Vector2';

export interface InputState {
  /** Cursor position in internal virtual screen pixels. */
  readonly pointerScreenPosition: Vector2;
  /** Whether the user has moved or clicked the pointer inside the viewport yet. */
  readonly hasPointerInteracted: boolean;
  /** True while the left mouse button (primary thrust) is held down. */
  readonly isPrimaryDown: boolean;
  /** True while right mouse button or Spacebar (retro-brake) is held down. */
  readonly isBrakingDown: boolean;
}

export type ClientToScreenMapper = (clientX: number, clientY: number) => Vector2;

/**
 * Captures mouse and keyboard inputs from the browser and exposes a clean,
 * frame-consistent snapshot without leaking DOM events into game systems.
 */
export class InputSystem {
  private readonly targetElement: HTMLElement;
  private readonly mapClientToScreen: ClientToScreenMapper;

  private pointerScreenPosition: Vector2;
  private hasPointerInteracted = false;
  private isPrimaryDown = false;
  private isRightMouseDown = false;
  private isSpaceDown = false;

  constructor(
    targetElement: HTMLElement,
    mapClientToScreen: ClientToScreenMapper,
    initialScreenPosition: Vector2,
  ) {
    this.targetElement = targetElement;
    this.mapClientToScreen = mapClientToScreen;
    this.pointerScreenPosition = initialScreenPosition;

    this.bindEvents();
  }

  public getState(): InputState {
    return {
      pointerScreenPosition: this.pointerScreenPosition,
      hasPointerInteracted: this.hasPointerInteracted,
      isPrimaryDown: this.isPrimaryDown,
      isBrakingDown: this.isRightMouseDown || this.isSpaceDown,
    };
  }

  /**
   * Keeps the default aim point above center if the window resizes before first mouse move.
   */
  public setDefaultPointerPosition(screenPos: Vector2): void {
    if (!this.hasPointerInteracted) {
      this.pointerScreenPosition = screenPos;
    }
  }

  public destroy(): void {
    window.removeEventListener('pointermove', this.onPointerMove);
    this.targetElement.removeEventListener('pointerdown', this.onPointerDown);
    window.removeEventListener('pointerup', this.onPointerUp);
    window.removeEventListener('pointercancel', this.onPointerCancel);
    this.targetElement.removeEventListener('contextmenu', this.onContextMenu);
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onWindowBlur);
  }

  private bindEvents(): void {
    window.addEventListener('pointermove', this.onPointerMove);
    this.targetElement.addEventListener('pointerdown', this.onPointerDown);
    window.addEventListener('pointerup', this.onPointerUp);
    window.addEventListener('pointercancel', this.onPointerCancel);
    this.targetElement.addEventListener('contextmenu', this.onContextMenu);
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onWindowBlur);
  }

  private readonly onPointerMove = (event: PointerEvent): void => {
    this.pointerScreenPosition = this.mapClientToScreen(
      event.clientX,
      event.clientY,
    );
    this.hasPointerInteracted = true;
  };

  private readonly onPointerDown = (event: PointerEvent): void => {
    this.pointerScreenPosition = this.mapClientToScreen(
      event.clientX,
      event.clientY,
    );
    this.hasPointerInteracted = true;

    if (event.button === 0) {
      this.isPrimaryDown = true;
    } else if (event.button === 2) {
      this.isRightMouseDown = true;
    }
  };

  private readonly onPointerUp = (event: PointerEvent): void => {
    if (event.button === 0) {
      this.isPrimaryDown = false;
    } else if (event.button === 2) {
      this.isRightMouseDown = false;
    }
  };

  private readonly onPointerCancel = (): void => {
    this.isPrimaryDown = false;
    this.isRightMouseDown = false;
  };

  private readonly onContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private readonly onKeyDown = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      event.preventDefault();
      this.isSpaceDown = true;
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent): void => {
    if (event.code === 'Space') {
      this.isSpaceDown = false;
    }
  };

  private readonly onWindowBlur = (): void => {
    this.isPrimaryDown = false;
    this.isRightMouseDown = false;
    this.isSpaceDown = false;
  };
}
