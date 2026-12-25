/**
 * DDS textures: a general-purpose module, with none of 5CAM's own rules in it. Encode an uncompressed DDS texture.
 */

import type { RgbaImage } from "./image.js";

const DDS_MAGIC = 0x20534444; // "DDS "
const DDSD_CAPS = 0x1;
const DDSD_HEIGHT = 0x2;
const DDSD_WIDTH = 0x4;
const DDSD_PITCH = 0x8;
const DDSD_PIXELFORMAT = 0x1000;
const DDPF_ALPHAPIXELS = 0x1;
const DDPF_RGB = 0x40;
const DDSCAPS_TEXTURE = 0x1000;
// The height and the pitch (width x 4) are 32-bit fields.
const MAX_HEIGHT = 0xffffffff;
const MAX_WIDTH = 0x3fffffff;

/** Encode as uncompressed A8R8G8B8 (BGRA byte order) DDS. */
export function encodeDds(image: RgbaImage): Uint8Array {
  const { width, height, data } = image;
  // Reject contradictory input rather than silently emitting garbage: the pixel
  // loop below assumes data.length === width*height*4, and a non-positive or
  // non-integer dimension yields a malformed header.
  for (const [name, side, max] of [["width", width, MAX_WIDTH], ["height", height, MAX_HEIGHT]] as const) {
    if (!Number.isInteger(side) || side < 1 || side > max) throw new Error(`${name} must be a whole number from 1 to ${max}, got ${side}`);
  }
  if (!((data as unknown) instanceof Uint8Array || (data as unknown) instanceof Uint8ClampedArray)) {
    throw new Error("image data must be a Uint8Array or Uint8ClampedArray");
  }
  if (data.length !== width * height * 4) {
    throw new Error(
      `image data length ${data.length} does not match ${width} x ${height} x 4 (= ${width * height * 4})`,
    );
  }
  const out = new Uint8Array(128 + width * height * 4);
  const view = new DataView(out.buffer);

  view.setUint32(0, DDS_MAGIC, true);
  view.setUint32(4, 124, true); // header size
  view.setUint32(8, DDSD_CAPS | DDSD_HEIGHT | DDSD_WIDTH | DDSD_PITCH | DDSD_PIXELFORMAT, true);
  view.setUint32(12, height, true);
  view.setUint32(16, width, true);
  view.setUint32(20, width * 4, true); // pitch
  view.setUint32(24, 0, true); // depth
  view.setUint32(28, 0, true); // mipmap count
  // 11 reserved DWORDs (32..72) stay zero.
  view.setUint32(76, 32, true); // pixel format size
  view.setUint32(80, DDPF_RGB | DDPF_ALPHAPIXELS, true);
  view.setUint32(84, 0, true); // fourCC
  view.setUint32(88, 32, true); // bit count
  view.setUint32(92, 0x00ff0000, true); // R mask
  view.setUint32(96, 0x0000ff00, true); // G mask
  view.setUint32(100, 0x000000ff, true); // B mask
  view.setUint32(104, 0xff000000, true); // A mask
  view.setUint32(108, DDSCAPS_TEXTURE, true); // caps
  // caps2..caps4 + reserved stay zero.

  // data.length is width*height*4, so every i..i+3 below is in bounds.
  for (let i = 0, o = 128; i < data.length; i += 4, o += 4) {
    out[o] = data[i + 2]!; // B
    out[o + 1] = data[i + 1]!; // G
    out[o + 2] = data[i]!; // R
    out[o + 3] = data[i + 3]!; // A
  }
  return out;
}
