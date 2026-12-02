import { BufferImageSource, Texture } from 'pixi.js';
import { GameConfig, type PaletteConfig } from '../core/GameConfig';

export interface PixelSpriteAssets {
  readonly shipTexture: Texture;
  readonly thrusterFrames: readonly [Texture, Texture];
  readonly reticleTexture: Texture;
  readonly unitPixelTexture: Texture;
}

export interface DynamicPixelBuffer {
  readonly width: number;
  readonly height: number;
  readonly rgba: Uint8Array;
  readonly source: BufferImageSource;
  readonly texture: Texture;
}

type PaletteLegend = Readonly<Record<string, number | null>>;

/**
 * Generates crisp nearest-neighbor pixel-art textures directly from RGBA byte buffers.
 * Guarantees zero texture-filtering blur for both static sprites and dynamic pixel-by-pixel asteroids.
 */
export class PixelArt {
  public static createCoreAssets(
    palette: PaletteConfig = GameConfig.palette,
  ): PixelSpriteAssets {
    const legend: PaletteLegend = {
      '.': null,
      d: palette.hullDark,
      m: palette.hullMid,
      l: palette.hullLight,
      c: palette.accentCyan,
      b: palette.accentCyanBright,
      t: palette.thrusterCore,
    };

    // 19x19 pixel-art scout miner ship facing right (+X, rotation = 0 rad).
    const shipRows = [
      '....ddd............',
      '....dmldd..........',
      '.....dmmldd........',
      '.....ddmmml........',
      '...ddddmmmml.......',
      '..ddmmdmmmmldd.....',
      '..dmlmdmmmmmmldd...',
      '..dmmmdmmmcccmldd..',
      '.ddtmmdmmccbcccmlbd',
      '.dttmmdmmccbcccmbbd',
      '.ddtmmdmmccbcccmlbd',
      '..dmmmdmmmcccmldd..',
      '..dmlmdmmmmmmldd...',
      '..ddmmdmmmmldd.....',
      '...ddddmmmml.......',
      '.....ddmmml........',
      '.....dmmldd........',
      '....dmldd..........',
      '....ddd............',
    ];

    // Two-frame animated cyan plasma plume anchored at the rear nozzle.
    const thrusterFrameA = [
      '....cc...',
      '..ccttcc.',
      '.cctbbttc',
      'cctbbbbtc',
      '.cctbbttc',
      '..ccttcc.',
      '....cc...',
    ];

    const thrusterFrameB = [
      '.....cc..',
      '...ccttc.',
      '..ctbbbtc',
      '.cctbbbtc',
      '..ctbbbtc',
      '...ccttc.',
      '.....cc..',
    ];

    // Minimalist 11x11 pixel navigation reticle around the cursor.
    const reticleRows = [
      'ccc.....ccc',
      'c.........c',
      'c.........c',
      '...........',
      '...........',
      '.....b.....',
      '...........',
      '...........',
      'c.........c',
      'c.........c',
      'ccc.....ccc',
    ];

    const whitePixel = new Uint8Array([255, 255, 255, 255]);

    return {
      shipTexture: PixelArt.textureFromGrid(shipRows, legend),
      thrusterFrames: [
        PixelArt.textureFromGrid(thrusterFrameA, legend),
        PixelArt.textureFromGrid(thrusterFrameB, legend),
      ],
      reticleTexture: PixelArt.textureFromGrid(reticleRows, legend, 190),
      unitPixelTexture: PixelArt.textureFromRgbaBuffer(whitePixel, 1, 1),
    };
  }

  /**
   * Allocates an updatable nearest-neighbor RGBA pixel buffer for procedural surfaces.
   */
  public static createDynamicBuffer(
    width: number,
    height: number,
  ): DynamicPixelBuffer {
    const rgba = new Uint8Array(width * height * 4);
    const source = new BufferImageSource({
      resource: rgba,
      width,
      height,
      format: 'rgba8unorm',
      scaleMode: 'nearest',
    });
    const texture = new Texture({ source });

    return { width, height, rgba, source, texture };
  }

  /**
   * Builds a nearest-neighbor PixiJS Texture from an ASCII pixel matrix.
   */
  public static textureFromGrid(
    rows: readonly string[],
    legend: PaletteLegend,
    alpha = 255,
  ): Texture {
    const height = rows.length;
    const width = rows[0]?.length ?? 0;
    const buffer = new Uint8Array(width * height * 4);

    for (let y = 0; y < height; y++) {
      const row = rows[y] ?? '';
      for (let x = 0; x < width; x++) {
        const symbol = row[x] ?? '.';
        const color = legend[symbol] ?? null;
        const offset = (y * width + x) * 4;

        if (color === null) {
          buffer[offset] = 0;
          buffer[offset + 1] = 0;
          buffer[offset + 2] = 0;
          buffer[offset + 3] = 0;
        } else {
          buffer[offset] = (color >> 16) & 0xff;
          buffer[offset + 1] = (color >> 8) & 0xff;
          buffer[offset + 2] = color & 0xff;
          buffer[offset + 3] = alpha;
        }
      }
    }

    return PixelArt.textureFromRgbaBuffer(buffer, width, height);
  }

  /**
   * Creates a crisp pixel-art texture from a raw RGBA byte buffer.
   */
  public static textureFromRgbaBuffer(
    rgba: Uint8Array,
    width: number,
    height: number,
  ): Texture {
    const source = new BufferImageSource({
      resource: rgba,
      width,
      height,
      format: 'rgba8unorm',
      scaleMode: 'nearest',
    });

    return new Texture({ source });
  }
}
