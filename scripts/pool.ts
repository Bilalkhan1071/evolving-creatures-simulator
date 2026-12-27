import { fork } from 'node:child_process';
import { cpus } from 'node:os';

/**
 * Runs jobs in separate processes, a few at a time, and leaves two cores free so
 * the computer stays usable. The script must call `serveJobs` when started with
 * --worker.
 */
export async function runJobs<Job, Result>(
  script: string,
  jobs: Job[],
  onResult: (result: Result, job: Job) => void,
): Promise<void> {
  const queue = [...jobs];
  const workers = Math.min(jobs.length, Math.max(1, cpus().length - 2));
  await Promise.all(
    Array.from({ length: workers }, async () => {
      for (let job = queue.shift(); job !== undefined; job = queue.shift()) {
        onResult(await inNewProcess<Job, Result>(script, job), job);
      }
    }),
  );
}

function inNewProcess<Job, Result>(script: string, job: Job): Promise<Result> {
  return new Promise((resolve, reject) => {
    const child = fork(script, ['--worker']);
    let result: { value: Result } | undefined;
    child.once('message', (value) => (result = { value: value as Result }));
    child.once('error', reject);
    child.once('exit', (code) =>
      result ? resolve(result.value) : reject(new Error(`A job failed (exit code ${code}): ${JSON.stringify(job)}`)),
    );
    child.send(job as object);
  });
}

export function serveJobs<Job, Result>(work: (job: Job) => Result): void {
  process.once('message', (job) => {
    process.send?.(work(job as Job), () => process.disconnect());
  });
}

export function wholeNumber(name: string, value: string): number {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw new Error(`--${name} must be a whole number above 0`);
  return n;
}
