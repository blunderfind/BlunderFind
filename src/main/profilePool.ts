/**
 * Shares the games among one helper per core (up to four). Jobs are built as they are handed out, so the analyses are
 * never all in memory. If a helper fails, what is missing stays for the caller, which computes it the old way.
 */
import { availableParallelism } from 'node:os';
import { join } from 'node:path';
import { Worker } from 'node:worker_threads';
import type { ProfileGame } from '../core/profile';
import type { RecordJob } from '../core/profileRecord';

const MAX_HELPERS = 4;
const PER_TURN = 10;
/** below this, starting the helpers costs more than they save */
export const WORTH_SHARING = 100;

export async function shareRecords(pending: (() => RecordJob | undefined)[], names: string[], done: (key: string, record: ProfileGame | null) => void): Promise<void> {
  let next = 0;
  const count = Math.min(MAX_HELPERS, availableParallelism());
  const helper = (): Promise<void> =>
    new Promise((finish) => {
      const worker = new Worker(join(__dirname, 'profileWorker.js'), { workerData: names });
      const end = (): void => {
        void worker.terminate();
        finish();
      };
      const give = (): void => {
        const jobs: RecordJob[] = [];
        while (jobs.length < PER_TURN && next < pending.length) {
          const job = pending[next++]!();
          if (job) jobs.push(job);
        }
        if (jobs.length === 0) end();
        else worker.postMessage(jobs);
      };
      worker.on('message', (answers: [string, ProfileGame | null][]) => {
        for (const [key, record] of answers) done(key, record);
        give();
      });
      worker.on('error', end);
      give();
    });
  await Promise.all(Array.from({ length: count }, helper));
}
