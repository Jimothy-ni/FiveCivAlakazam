/**
 * Checks on a PNG picked for import. Decoding allocates width × height × 4
 * bytes, so the size is read from the IHDR header first and an oversized image
 * is refused before any pixels are unpacked; the pixels are then checked without
 * being kept (core/art/pngFile.ts). Electron-free, for unit tests.
 */

import { isReadablePng, MAX_IMAGE_SIDE, readPngSize, UNREADABLE_PNG } from '../core/art/pngFile';

export { MAX_IMAGE_SIDE, readPngSize };

/** The largest file accepted, so a huge file is not read into memory at all. */
export const MAX_IMAGE_BYTES = 64 * 1024 * 1024;

/**
 * Check a file picked for import, unpacking off the main thread. Throws a plain
 * message for each way it can be refused; returns the size. Always settles.
 */
export async function checkImportablePng(buffer: Buffer): Promise<{ width: number; height: number }> {
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new Error(`That image file is too large (${Math.round(buffer.length / 1024 / 1024)} MB). Use a PNG under ${MAX_IMAGE_BYTES / 1024 / 1024} MB.`);
  }
  const size = readPngSize(buffer);
  if (!size) throw new Error(UNREADABLE_PNG);
  if (size.width === 0 || size.height === 0) throw new Error('That PNG image is empty (0 pixels wide or high).');
  if (size.width > MAX_IMAGE_SIDE || size.height > MAX_IMAGE_SIDE) {
    throw new Error(
      `That image is ${size.width}×${size.height} pixels. Images can be at most ${MAX_IMAGE_SIDE} pixels on a side; shrink it in an image editor first.`
    );
  }
  if (!(await isReadablePng(buffer))) throw new Error(UNREADABLE_PNG);
  return size;
}
