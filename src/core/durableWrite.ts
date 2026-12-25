/** Writing so that a power cut right after finds the bytes on the disk (Node-only): the project, its pictures, an export. */

import { closeSync, fchmodSync, fsyncSync, openSync, writeFileSync } from 'node:fs';
import { open } from 'node:fs/promises';

/**
 * What a file system answers that cannot flush one file (some network folders and mounted devices; Windows' "invalid
 * function" is EISDIR here). The bytes are written, so this is no failed write; a full disk or a broken one still is.
 */
const CANNOT_FLUSH = new Set(['EINVAL', 'ENOSYS', 'ENOTSUP', 'EOPNOTSUPP', 'EISDIR']);

/**
 * Write `bytes` to `path` and flush them to the disk before returning. `mode`: the permissions the file is to have; it
 * never has wider ones on the way. Without it, the system's own for a new file.
 */
export async function writeDurably(path: string, bytes: string | Uint8Array, mode?: number): Promise<void> {
  const handle = await open(path, 'w', mode);
  try {
    // The system takes away from the mode a new file asks for. A disk without permissions refuses; there is nothing to keep there.
    if (mode !== undefined && process.platform !== 'win32') await handle.chmod(mode).catch(() => undefined);
    await handle.writeFile(bytes);
    await handle.sync().catch((err: NodeJS.ErrnoException) => {
      if (!CANNOT_FLUSH.has(err.code ?? '')) throw err;
    });
  } finally {
    await handle.close();
  }
}

/** {@link writeDurably} in one go, for the settings. */
export function writeDurablySync(path: string, bytes: string | Uint8Array, mode?: number): void {
  const file = openSync(path, 'w', mode);
  try {
    if (mode !== undefined && process.platform !== 'win32') {
      try {
        fchmodSync(file, mode);
      } catch {
        // A disk without permissions.
      }
    }
    writeFileSync(file, bytes);
    try {
      fsyncSync(file);
    } catch (err) {
      if (!CANNOT_FLUSH.has((err as NodeJS.ErrnoException).code ?? '')) throw err;
    }
  } finally {
    closeSync(file);
  }
}

/** Flush a folder's entries (a rename in it) to disk. Not possible on Windows, and best effort elsewhere. */
export async function syncFolder(dir: string): Promise<void> {
  if (process.platform === 'win32') return;
  try {
    const handle = await open(dir, 'r');
    try {
      await handle.sync();
    } finally {
      await handle.close();
    }
  } catch {
    // Some file systems refuse to sync a folder; the files in it are already synced.
  }
}
