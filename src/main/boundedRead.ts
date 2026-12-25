/**
 * Reading a file of a folder the user does not control (the game's install, Steam's library list), defensively:
 * only a regular file by lstat; opened without following links and without blocking (a FIFO or device never hangs or
 * floods the read); the opened handle checked by fstat to be the same regular file lstat saw (same device and inode,
 * so it was not swapped in between); read into a fixed buffer of the limit plus one byte, a file that fills it skipped.
 * Electron-free.
 */

import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';

/** At most `limit` bytes of a regular file, or undefined (missing, not a regular file, swapped, or bigger than `limit`). */
export function readBoundedFile(path: string, limit: number): Promise<Buffer | undefined> {
  return readChecked(path, limit, false);
}

/**
 * The first `limit` bytes of a regular file (all of it when shorter), with the same checks as {@link readBoundedFile}:
 * for a scan that needs only the start of a file of any size. Undefined when missing, not a regular file or swapped.
 */
export function readBoundedPrefix(path: string, limit: number): Promise<Buffer | undefined> {
  return readChecked(path, limit, true);
}

async function readChecked(path: string, limit: number, prefix: boolean): Promise<Buffer | undefined> {
  let seen: { dev: number; ino: number };
  try {
    const st = await lstat(path);
    if (!st.isFile() || (!prefix && st.size > limit)) return undefined;
    seen = { dev: st.dev, ino: st.ino };
  } catch {
    return undefined;
  }
  const flags = constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0);
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  try {
    handle = await open(path, flags);
    const st = await handle.stat();
    if (!st.isFile() || st.dev !== seen.dev || st.ino !== seen.ino || (!prefix && st.size > limit)) return undefined;
    // One byte past the limit tells a whole read that the file grew past it; a prefix stops at the limit. Room is made
    // for the file's own size first (a mod of 600 small files must not clear 16 MB for each), more only if it grew.
    const most = prefix ? limit : limit + 1;
    let buf = Buffer.alloc(Math.min(most, st.size + 1));
    let got = 0;
    for (;;) {
      if (got === buf.length) {
        if (got >= most) break;
        buf = Buffer.concat([buf], Math.min(most, 2 * got));
      }
      const { bytesRead } = await handle.read(buf, got, buf.length - got, got);
      if (bytesRead === 0) break;
      got += bytesRead;
    }
    if (!prefix && got > limit) return undefined;
    return buf.subarray(0, got);
  } catch {
    return undefined;
  } finally {
    await handle?.close().catch(() => undefined);
  }
}
