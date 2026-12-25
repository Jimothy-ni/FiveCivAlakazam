/** The worker thread that reads one of a project's large files (./sourceInfo.ts): it sends back what the file says and ends. */

import { parentPort, workerData } from 'node:worker_threads';
import { readSourceInfo, type SourceAsk } from './sourceInfo';
import { workerReply } from './workerCall';

void workerReply(readSourceInfo(workerData as SourceAsk)).then((reply) => parentPort?.postMessage(reply));
