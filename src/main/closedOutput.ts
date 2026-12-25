/**
 * The app outlives whatever reads what it prints (a terminal that was closed, a script that ended): each later line then
 * fails, and unheard that failure is "A JavaScript error occurred in the main process" on the screen. Electron-free.
 */

import type { EventEmitter } from 'node:events';

/** The failures of an output nobody reads any more: a pipe with no other end, and a terminal that is gone. */
const NOBODY_READS = new Set(['EPIPE', 'EIO']);

export function outliveClosedOutput(outputs: readonly EventEmitter[] = [process.stdout, process.stderr]): void {
  for (const output of outputs) {
    output.on('error', (err: NodeJS.ErrnoException) => {
      if (!NOBODY_READS.has(err.code ?? '')) throw err;
    });
  }
}
