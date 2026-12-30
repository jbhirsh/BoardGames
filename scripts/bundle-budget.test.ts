// @vitest-environment node
import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { describe, expect, it, vi } from 'vitest';
import { bundleBudget, firstVisit, weigh, type Built } from './bundle-budget.ts';

const chunk = (fileName: string, code: string, imports: string[] = [], css: string[] = []): Built => ({
  type: 'chunk',
  fileName,
  name: fileName.replace('.js', ''),
  code,
  imports,
  css,
});
const sheet: Built = { type: 'asset', fileName: 'main.css', source: 'body{}' };
const files = [
  chunk('main.js', 'main', ['react.js'], ['main.css']),
  chunk('react.js', 'react', ['main.js', 'react']),
  chunk('later.js', 'loaded on demand'),
  sheet,
];
const zipped = (...texts: string[]) => texts.reduce((sum, text) => sum + gzipSync(text).length, 0);

describe('the bundle budget', () => {
  it('weighs the entry, what it imports up front and their styles, and nothing loaded later', () => {
    expect(firstVisit(files, 'main.js')).toEqual({ script: zipped('main', 'react'), style: zipped('body{}') });
  });

  it('names only what is over', () => {
    const { lines, over } = weigh({ script: 2000, style: 500 }, { script: 1000, style: 500 });
    expect(lines).toEqual([
      'first visit script: 2.0 kB gzipped, budget 1.0 kB',
      'first visit style: 0.5 kB gzipped, budget 0.5 kB',
    ]);
    expect(over).toEqual([lines[0]]);
  });

  /** Runs the plugin's hook on a bundle, answering what it logged. */
  function build(budget: number, bundle: Record<string, unknown>, isProduction = true) {
    const info = vi.fn();
    const plugin = bundleBudget({ script: budget, style: budget });
    (plugin.configResolved as (config: { isProduction: boolean }) => void)({ isProduction });
    const hook = plugin.generateBundle as Extract<Plugin['generateBundle'], (...args: never[]) => unknown>;
    void hook.call({ info } as never, {} as never, bundle as never, false);
    return info.mock.calls.map(([line]: unknown[]) => String(line));
  }
  const bundle = {
    'main.js': { type: 'chunk', fileName: 'main.js', name: 'main', code: 'main', imports: [] },
    'main.css': sheet,
    'index.html': { type: 'asset', fileName: 'index.html', source: '' },
  };

  it('logs both sizes within budget, and fails the build over it', () => {
    expect(build(1000, bundle)).toHaveLength(2);
    expect(() => build(1, bundle)).toThrow(/over the bundle budget.*first visit script/);
  });

  it('weighs no development build, which carries React’s development code', () => {
    expect(build(1, bundle, false)).toEqual([]);
  });

  it('passes a build with no page, and fails a page whose main chunk is gone', () => {
    expect(build(1, { 'sw.js': { type: 'chunk', fileName: 'sw.js', name: 'sw', code: 'sw', imports: [] } })).toEqual(
      [],
    );
    expect(() => build(1000, { 'index.html': bundle['index.html'] })).toThrow(/no main chunk/);
  });
});
