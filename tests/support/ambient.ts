import type { AmbientPixels } from "../../src/modules/ambient/types.ts";

export type RGB = [number, number, number];

export function image(
  width: number,
  height: number,
  paint: (x: number, y: number) => RGB | null,
): AmbientPixels {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const rgb = paint(x, y);
      if (rgb) data.set([...rgb, 255], (y * width + x) * 4);
    }
  }
  return { data, height, width };
}

export const solid = (rgb: RGB, width = 40, height = 30) =>
  image(width, height, () => rgb);

export const hueDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
};

export const ORANGE: RGB = [235, 120, 30];

export const TEAL: RGB = [20, 150, 160];

export const NAVY: RGB = [20, 40, 120];
