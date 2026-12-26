// @vitest-environment node
import { describe, it, expect, vi, afterEach } from 'vitest';
import { instantiateNow } from '../pdfjs/syncWasm';

// (module (import "env" "base" (global i32)) (func (export "next") (result i32)
//   global.get 0 i32.const 1 i32.add))
const BYTES = new Uint8Array([
  0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 127, 2, 13, 1, 3, 101, 110, 118, 4, 98, 97, 115, 101, 3, 127, 0, 3, 2,
  1, 0, 7, 8, 1, 4, 110, 101, 120, 116, 0, 0, 10, 9, 1, 7, 0, 35, 0, 65, 1, 106, 11,
]);
const imports = { env: { base: 41 } };
const next = (instance: WebAssembly.Instance) => (instance.exports.next as () => number)();

afterEach(() => vi.restoreAllMocks());

describe("the pdf.js worker's WebAssembly compile", () => {
  it('replaces the promise compile, which WebKit can leave unsettled', () => {
    expect(WebAssembly.instantiate).toBe(instantiateNow);
  });

  it('answers bytes with a module and its instance, never using an async compile', async () => {
    const compile = vi.spyOn(WebAssembly, 'compile');
    const result = (await WebAssembly.instantiate(
      BYTES,
      imports,
    )) as unknown as WebAssembly.WebAssemblyInstantiatedSource;
    expect(result.module).toBeInstanceOf(WebAssembly.Module);
    expect(next(result.instance)).toBe(42);
    expect(compile).not.toHaveBeenCalled();
  });

  it('answers a compiled module with its instance alone', async () => {
    const instance = await instantiateNow(new WebAssembly.Module(BYTES), imports);
    expect(instance).toBeInstanceOf(WebAssembly.Instance);
    expect(next(instance as WebAssembly.Instance)).toBe(42);
  });

  it('rejects bytes that are no module, so pdf.js falls back to its JavaScript decoder', async () => {
    const answer = instantiateNow(new Uint8Array([1, 2, 3]));
    await expect(answer).rejects.toThrow(WebAssembly.CompileError);
  });
});
