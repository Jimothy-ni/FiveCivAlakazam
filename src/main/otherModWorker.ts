/** The worker thread that reads another mod (./otherModRead.ts): given what to read, it sends back the answer and ends. */

import { parentPort, workerData } from 'node:worker_threads';
import { readOtherMod, type OtherModAsk } from './otherModRead';
import { workerReply } from './workerCall';

void workerReply(readOtherMod(workerData as OtherModAsk)).then((reply) => parentPort?.postMessage(reply));
