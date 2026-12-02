import { Vector2 } from '../utils/Vector2';

/**
 * 2D Camera mapping world coordinates to internal virtual screen coordinates.
 * World (0, 0) corresponds to the center of the viewport when camera position is (0, 0).
 */
export class Camera {
  public position: Vector2 = Vector2.zero();
  public zoom = 1;

  private viewportWidth: number;
  private viewportHeight: number;

  constructor(viewportWidth: number, viewportHeight: number) {
    this.viewportWidth = Math.max(1, viewportWidth);
    this.viewportHeight = Math.max(1, viewportHeight);
  }

  public setViewportSize(width: number, height: number): void {
    this.viewportWidth = Math.max(1, width);
    this.viewportHeight = Math.max(1, height);
  }

  public getViewportWidth(): number {
    return this.viewportWidth;
  }

  public getViewportHeight(): number {
    return this.viewportHeight;
  }

  /**
   * Converts internal virtual screen coordinates (top-left origin) to world coordinates.
   */
  public screenToWorld(screenPoint: Vector2): Vector2 {
    const centeredX = (screenPoint.x - this.viewportWidth * 0.5) / this.zoom;
    const centeredY = (screenPoint.y - this.viewportHeight * 0.5) / this.zoom;
    return new Vector2(this.position.x + centeredX, this.position.y + centeredY);
  }

  /**
   * Converts world coordinates to internal virtual screen coordinates.
   */
  public worldToScreen(worldPoint: Vector2): Vector2 {
    const screenX =
      (worldPoint.x - this.position.x) * this.zoom + this.viewportWidth * 0.5;
    const screenY =
      (worldPoint.y - this.position.y) * this.zoom + this.viewportHeight * 0.5;
    return new Vector2(screenX, screenY);
  }
}
