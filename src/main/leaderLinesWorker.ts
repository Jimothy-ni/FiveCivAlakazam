/**
 * The worker thread that reads the game leaders' words from the user's own install (src/main/civ5Game.ts): given where
 * to look (`workerData`, a LeaderLinesAsk), it sends back one result and ends. It runs with a memory cap and is
 * terminated by the main process when its time is up, so a crafted file can freeze or exhaust only this thread.
 */

import { parentPort, workerData } from 'node:worker_threads';
import { findLeaderLines, type LeaderLinesAsk } from './civ5Game';

void findLeaderLines(workerData as LeaderLinesAsk).then(
  (r) => parentPort?.postMessage(r),
  () => parentPort?.postMessage({ found: false, why: 'failed' })
);
