/**
 * The size of a PNG, JPEG or WebP picture, read from the start of its file without decoding it: a picture is unpacked to
 * four bytes a pixel, whatever its file's size, and one of a few megabytes can take more memory than the window has
 * (browser-safe).
 */

/** The longest side a picture may have. The widest the game draws from one is 1600 px (a leader's still scene, ./pictures.ts). */
export const MAX_IMAGE_SIDE = 8192;

/** How much of a file holds its size: photos can have a large preview of themselves in front of it. */
const HEADER_BYTES = 1024 * 1024;

interface PixelSize {
  width: number;
  height: number;
}

/** The size `file` (its start is enough) says it has, or null when it cannot be told: another kind of file, or a damaged one. */
export function sizeInHeader(file: Uint8Array): PixelSize | null {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength);
  const text = (at: number, length: number) => String.fromCharCode(...file.subarray(at, at + length));
  try {
    if (view.getUint32(0) === 0x89504e47) return text(12, 4) === 'IHDR' ? { width: view.getUint32(16), height: view.getUint32(20) } : null;
    if (view.getUint16(0) === 0xffd8) return jpegSize(view);
    if (text(0, 4) === 'RIFF' && text(8, 4) === 'WEBP') {
      const kind = text(12, 4);
      const three = (at: number) => view.getUint16(at, true) + (view.getUint8(at + 2) << 16) + 1;
      if (kind === 'VP8X') return { width: three(24), height: three(27) };
      if (kind === 'VP8 ') return { width: view.getUint16(26, true) & 0x3fff, height: view.getUint16(28, true) & 0x3fff };
      if (kind === 'VP8L') {
        const bits = view.getUint32(21, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 };
      }
    }
    return null;
  } catch (err) {
    // Cut off before its size.
    if (err instanceof RangeError) return null;
    throw err;
  }
}

/** A JPEG is a row of marked parts, each saying how long it is; the one that starts the picture has its size. */
function jpegSize(view: DataView): PixelSize | null {
  for (let at = 2; view.getUint8(at) === 0xff; ) {
    const mark = view.getUint8(at + 1);
    if (mark === 0xff) at += 1;
    else if (mark === 0x01 || (mark >= 0xd0 && mark <= 0xd8)) at += 2;
    // C4, C8 and CC lie among the marks that start a picture and are none.
    else if (mark >= 0xc0 && mark <= 0xcf && mark !== 0xc4 && mark !== 0xc8 && mark !== 0xcc) return { width: view.getUint16(at + 7), height: view.getUint16(at + 5) };
    else if (mark === 0xd9 || mark === 0xda) return null;
    else at += 2 + view.getUint16(at + 2);
  }
  return null;
}

/** Why a picture of this size is refused, or null when it is not. */
export function tooManyPixels({ width, height }: PixelSize): string | null {
  return Math.max(width, height) > MAX_IMAGE_SIDE ? `This picture is ${width}×${height} pixels. Choose one up to ${MAX_IMAGE_SIDE} pixels on each side.` : null;
}

/** The same of a file, before it is decoded; null too when its start does not say its size. */
export async function tooManyPixelsIn(file: Blob): Promise<string | null> {
  const size = sizeInHeader(new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer()));
  return size && tooManyPixels(size);
}
