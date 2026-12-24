// Starts pdf.js's worker (./worker.ts). Separate so its options stay literals Vite can read,
// which mutation testing's switches (Stryker) would hide.
export function startWorker(): Worker {
  return new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
}
