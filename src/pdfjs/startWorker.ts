// Starts pdf.js's worker (./worker.ts). Separate so options stay literals Vite can read, unhidden
// by Stryker.
export function startWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}
