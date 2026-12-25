import { withSystemWords } from '../core/failureWords';
import { asUtf8, checkSource, tooLarge } from '../core/packFiles';
import { randomUUID } from 'node:crypto';
import { MAX_WAV_BYTES, checkWav } from '../core/art/wav';
import type { ArtAsset } from '../core/types';
import { MAX_IMAGE_BYTES, checkImportablePng } from './pngInfo';
import { writeImportedAsset } from './projectFiles';

/** Write the file, or say in plain words that the project folder did not take it (the system's words name folders). */
export async function writeMedia(dir: string, fileName: string, bytes: Uint8Array, pending: Set<string>): Promise<void> {
  try {
    await writeImportedAsset(dir, fileName, bytes, pending);
  } catch (cause) {
    throw new Error(withSystemWords('This file could not be saved in the project folder. Check that the folder is still there, that you can write to it and that the disk has room.', cause), { cause });
  }
}

/** Only the main process picks the filename. Never use the display name as a path. */
export async function saveMedia(dir: string, name: string, bytes: Uint8Array, kind: 'png' | 'wav' | 'pack', pending: Set<string>): Promise<ArtAsset> {
  if (kind === 'pack' && typeof name === 'string') {
    const large = bytes instanceof Uint8Array && tooLarge(name, bytes.byteLength);
    if (large) throw new Error(large);
    bytes = asUtf8(name, bytes);
    checkSource(name, bytes);
    if (name.toLowerCase().endsWith('.png')) await checkImportablePng(Buffer.from(bytes));
    const id = 'studio-' + randomUUID();
    const fileName = id + '.pack';
    await writeMedia(dir, fileName, bytes, pending);
    return { id, fileName, originalName:name, width:0, height:0 };
  }
  if (!(bytes instanceof Uint8Array) || typeof name !== 'string' || (kind !== 'wav' && kind !== 'png')) {
    throw new Error('Choose a picture or recording.');
  }
  if (bytes.byteLength > (kind === 'wav' ? MAX_WAV_BYTES : MAX_IMAGE_BYTES)) throw new Error(`This file is too large (${Math.round(bytes.byteLength / 1024 / 1024)} MB). Use one up to ${(kind === 'wav' ? MAX_WAV_BYTES : MAX_IMAGE_BYTES) / 1024 / 1024} MB.`);
  const buffer = Buffer.from(bytes);
  const details = kind === 'wav' ? { width: 0, height: 0, duration: checkWav(buffer) } : await checkImportablePng(buffer);
  const id = 'studio-' + randomUUID();
  const fileName = id + '.' + kind;
  await writeMedia(dir, fileName, buffer, pending);
  return { id, fileName, originalName: name.slice(0, 200) || fileName, ...details };
}
