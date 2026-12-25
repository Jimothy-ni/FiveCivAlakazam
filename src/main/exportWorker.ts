/**
 * The worker thread that builds a mod for an export (./exportBuild.ts): given the frozen project and where
 * it goes (`workerData`), it sends back the built files and the zip, or why it failed, and ends. The window stays
 * responsive while a large project's pictures are converted.
 */

import { parentPort, workerData } from 'node:worker_threads';
import { buildForExport, type ExportBuildInput } from './exportBuild';
import { workerReply } from './workerCall';

// Copied, not transferred: small buffers share Node's pool, which cannot be handed to another thread.
void workerReply(buildForExport(workerData as ExportBuildInput)).then((reply) => parentPort?.postMessage(reply));
