// WebKit sometimes never settles WebAssembly.instantiate's promise in a worker. pdf.js's image
// decoder then never starts: the page stops drawing part way, and so does every page queued
// behind it. So pdf.js's worker compiles synchronously, which leaves no promise for the engine to
// lose. A worker may compile any size this way. Imported for its effect by ./worker.ts only: the
// page's own WebAssembly is left alone.

/** WebAssembly.instantiate with the compile done at once: the same answers, and rejections. */
export async function instantiateNow(
  source: BufferSource | WebAssembly.Module,
  imports?: WebAssembly.Imports,
): Promise<WebAssembly.Instance | WebAssembly.WebAssemblyInstantiatedSource> {
  if (source instanceof WebAssembly.Module) return new WebAssembly.Instance(source, imports);
  const module = new WebAssembly.Module(source);
  return { module, instance: new WebAssembly.Instance(module, imports) };
}

WebAssembly.instantiate = instantiateNow as typeof WebAssembly.instantiate;
