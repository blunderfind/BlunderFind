/** A helper on another core: receives a few games, returns their records. */
import { parentPort, workerData } from 'node:worker_threads';
import { profileRecord, type RecordJob } from '../core/profileRecord';

const names = workerData as string[];
parentPort?.on('message', (jobs: RecordJob[]) => parentPort?.postMessage(jobs.map((j) => [j.key, profileRecord(j, names)])));
