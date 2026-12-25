/**
 * DDS files holding BC1 (DXT1) or BC3 (DXT5) blocks, and a reader for any DDS
 * header (the picture preview's, and the checks'). Browser-safe. The blocks and the
 * file are the copied module's (vendor/modules/block-compression.ts); here is what the game asks of them.
 *
 * The header is the one the game's own pictures carry. 4,297 of the game's
 * 4,338 DXT files, every Dawn of Man among them (read from the archives'
 * headers, e.g. `dom_clinton_alderdice.dds` in SteamPunkTextures.fpk), have:
 *   flags = CAPS | HEIGHT | WIDTH | PIXELFORMAT (0x1007), pitchOrLinearSize 0,
 *   depth 0, mipmap count 0; pixel format: size 32, flags FOURCC (0x4), fourCC
 *   "DXT1"/"DXT5", no bit count or masks; caps TEXTURE (0x1000).
 * 5CAM writes exactly that (`linearSize: false`), with the unused words zero (the game's files
 * carry their converter's name there, "FTXTInterface Compressed" and "COLOR", which nothing
 * reads). The DDS documentation makes DDSD_LINEARSIZE and the linear size
 * optional for a compressed texture ("required when pitch is provided"); a
 * reader computes the size from the width, height and format. A few game files
 * (the loose `Assets/UI/Art/Icons/CityIcon128.dds`, flags 0x81007) do set it;
 * the game reads both. Whether the game shows a 5CAM file is game test G170.
 * Uncompressed files stay with the vendored `encodeDds` (vendor/modules/dds.ts).
 */

import type { RgbaImage } from '../vendor/modules/image';
import { blockBytes, decodeBc1, decodeBc3, encodeBlockDds, type BlockFormat } from '../vendor/modules/block-compression';

const DDS_MAGIC = 0x20534444; // "DDS "
const DDPF_FOURCC = 0x4;

/**
 * Encode `image` as a DDS file of BC1 or BC3 blocks, no mipmaps. BC1 drops
 * alpha (every pixel opaque); use BC3 for an image with transparency.
 * Throws on a malformed image. Width and height need not be multiples of 4 (the
 * format pads the last blocks), but the game's own compressed files all are, and
 * `encodeArt` (artFormat.ts) only compresses those.
 */
export function encodeDdsCompressed(image: RgbaImage, format: BlockFormat): Uint8Array {
  return encodeBlockDds(image, format === 'BC1' ? { format, alpha: 'ignore', linearSize: false } : { format, linearSize: false });
}

interface DdsHeaderInfo {
  width: number;
  height: number;
  flags: number;
  pitchOrLinearSize: number;
  mipMapCount: number;
  pixelFormatFlags: number;
  /** "DXT1", "DXT5"… when the pixel format is a fourCC one, else "". */
  fourCC: string;
  rgbBitCount: number;
  caps: number;
  caps2: number;
}

/** Read a DDS file's header. Throws when it is not a DDS file. */
export function readDdsHeader(bytes: Uint8Array): DdsHeaderInfo {
  if (bytes.length < 128) throw new Error(`not a DDS file: ${bytes.length} bytes, a header is 128`);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (view.getUint32(0, true) !== DDS_MAGIC || view.getUint32(4, true) !== 124) throw new Error('not a DDS file: no "DDS " magic and 124-byte header');
  const pfFlags = view.getUint32(80, true);
  const fcc = view.getUint32(84, true);
  return {
    height: view.getUint32(12, true),
    width: view.getUint32(16, true),
    flags: view.getUint32(8, true),
    pitchOrLinearSize: view.getUint32(20, true),
    mipMapCount: view.getUint32(28, true),
    pixelFormatFlags: pfFlags,
    fourCC: pfFlags & DDPF_FOURCC ? String.fromCharCode(fcc & 0xff, (fcc >> 8) & 0xff, (fcc >> 16) & 0xff, (fcc >>> 24) & 0xff) : '',
    rgbBitCount: view.getUint32(88, true),
    caps: view.getUint32(108, true),
    caps2: view.getUint32(112, true),
  };
}

/**
 * The top level of a DDS file as RGBA: DXT1, DXT5, or uncompressed 32-bit with
 * the A8R8G8B8 masks (what 5CAM writes, and the game's own uncompressed UI
 * files). Throws on any other pixel format or a short file.
 */
export function decodeDds(bytes: Uint8Array): RgbaImage {
  const h = readDdsHeader(bytes);
  const body = bytes.subarray(128);
  // The top level alone: a game file may hold smaller ones after it.
  if (h.fourCC === 'DXT1') return decodeBc1(body.subarray(0, blockBytes('BC1', h.width, h.height)), h.width, h.height);
  if (h.fourCC === 'DXT5') return decodeBc3(body.subarray(0, blockBytes('BC3', h.width, h.height)), h.width, h.height);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const masks = [92, 96, 100, 104].map((o) => view.getUint32(o, true));
  if (h.fourCC !== '' || h.rgbBitCount !== 32 || masks.join() !== [0xff0000, 0xff00, 0xff, 0xff000000].join()) {
    throw new Error(`unsupported DDS pixel format: fourCC "${h.fourCC}", ${h.rgbBitCount} bits`);
  }
  const n = h.width * h.height * 4;
  if (body.length < n) throw new Error(`DDS data is ${body.length} bytes; ${h.width} x ${h.height} needs ${n}`);
  const data = new Uint8Array(n);
  for (let i = 0; i < n; i += 4) {
    data[i] = body[i + 2]!;
    data[i + 1] = body[i + 1]!;
    data[i + 2] = body[i]!;
    data[i + 3] = body[i + 3]!;
  }
  return { width: h.width, height: h.height, data };
}
