/** A rename that waits out another program's short hold on a file (Node-only): saving a project, putting an export in place. */

import { rename } from 'node:fs/promises';

/** Whether a rename failed as Windows makes it fail while another program holds the file. */
export function isShortHold(err: unknown): boolean {
  const code = (err as { code?: unknown } | null)?.code;
  return code === 'EPERM' || code === 'EBUSY' || code === 'EACCES';
}

/**
 * Rename, retrying briefly on the errors Windows gives while another program
 * (a virus scanner, a file indexer) holds the target open for a moment.
 */
export async function renameWithRetry(from: string, to: string): Promise<void> {
  for (let attempt = 0; ; attempt++) {
    try {
      await rename(from, to);
      return;
    } catch (err) {
      if (attempt >= 4 || !isShortHold(err)) throw err;
      await new Promise((r) => setTimeout(r, 40 * (attempt + 1)));
    }
  }
}
