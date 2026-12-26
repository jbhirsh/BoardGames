// pdf.js's worker, with polyfills and the synchronous WebAssembly compile (./syncWasm.ts)
// installed first by import order.
import './polyfills';
import './syncWasm';
import 'pdfjs-dist/build/pdf.worker.mjs';
