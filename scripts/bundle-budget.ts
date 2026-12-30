// A budget on what a first visit downloads (#780): its JavaScript and styles, gzipped. The JavaScript is the entry's
// and everything it imports up front. The build fails over budget and prints both sizes, so CI's build step tracks them. A code change
// that needs more raises the budget in the same PR, where review sees it.

import { gzipSync } from 'node:zlib';
import type { Plugin } from 'vite';
import { must } from '../shared/must.ts';

/** The most each may weigh, in gzipped bytes. */
export interface Budget {
  script: number;
  style: number;
}

/** A built file, as far as the budget reads it. */
export type Built =
  | { type: 'chunk'; fileName: string; name: string; code: string; imports: string[]; css: string[] }
  | { type: 'asset'; fileName: string; source: string | Uint8Array };

/** What a first visit to the entry chunk `name` downloads, in gzipped bytes. */
export function firstVisit(files: Built[], name: string): Budget {
  const byName = new Map(files.map((file) => [file.fileName, file]));
  const scripts = new Set<string>();
  const styles = new Set<string>();
  const add = (fileName: string) => {
    const file = byName.get(fileName);
    if (file?.type !== 'chunk' || scripts.has(fileName)) return;
    scripts.add(fileName);
    file.css.forEach((css) => styles.add(css));
    file.imports.forEach(add);
  };
  add(name);
  const size = (names: Set<string>) =>
    [...names].reduce((sum, fileName) => {
      const file = must(byName.get(fileName));
      return sum + gzipSync(file.type === 'chunk' ? file.code : file.source).length;
    }, 0);
  return { script: size(scripts), style: size(styles) };
}

const kb = (bytes: number) => `${(bytes / 1000).toFixed(1)} kB`;

/** The budget's line for each of the two, and which are over. */
export function weigh(size: Budget, budget: Budget): { lines: string[]; over: string[] } {
  const lines = (['script', 'style'] as const).map((kind) => ({
    kind,
    text: `first visit ${kind}: ${kb(size[kind])} gzipped, budget ${kb(budget[kind])}`,
  }));
  return {
    lines: lines.map((line) => line.text),
    over: lines.filter(({ kind }) => size[kind] > budget[kind]).map((line) => line.text),
  };
}

export function bundleBudget(budget: Budget): Plugin {
  // A development build carries React's development code, which no visitor downloads. PR GIFs builds that way.
  let production = true;
  return {
    name: 'bundle-budget',
    apply: 'build',
    enforce: 'post',
    configResolved(config) {
      production = config.isProduction;
    },
    generateBundle(_, bundle) {
      if (!production) return;
      const files = Object.values(bundle).map((file): Built =>
        file.type === 'chunk'
          ? { ...file, css: [...(file.viteMetadata?.importedCss ?? [])] }
          : { type: 'asset', fileName: file.fileName, source: file.source },
      );
      const entry = files.find((file) => file.type === 'chunk' && file.name === 'main');
      // A build with no page has nothing to weigh. A page without its main chunk is a rename this must follow.
      if (!entry) {
        if (bundle['index.html']) throw new Error('bundle budget: the app has no main chunk to weigh');
        return;
      }
      const { lines, over } = weigh(firstVisit(files, entry.fileName), budget);
      if (over.length) {
        throw new Error(
          `over the bundle budget (scripts/bundle-budget.ts): ${over.join('; ')}. Load it later with an import(), or raise the budget in vite.config.ts and say why.`,
        );
      }
      lines.forEach((line) => this.info(line));
    },
  };
}
