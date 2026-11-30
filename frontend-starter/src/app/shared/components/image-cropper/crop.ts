/** Square of the source image that will be kept. */
export interface CropRect {
  sx: number;
  sy: number;
  size: number;
}

/**
 * `zoom` goes from 1 (largest possible square) upwards; `x` and `y` place that square
 * from 0 (left / top) to 1 (right / bottom). The square never leaves the image.
 */
export function cropRect(width: number, height: number, zoom: number, x: number, y: number): CropRect {
  const size = Math.min(width, height) / Math.max(1, zoom);
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return { sx: (width - size) * clamp(x), sy: (height - size) * clamp(y), size };
}
