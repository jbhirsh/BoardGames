// Which unit test files share their workers (#780): those with no page that mock no module. A file in a shared worker
// finds the modules the files before it loaded, with whatever they hold. So a mock of one could reach the wrong file,
// or miss its own. The rest get a fresh worker each, as before. So does a file that says `// @own-worker` with why,
// as it reads state a process holds once.

import { globSync, readFileSync } from 'node:fs';

/** Vitest's default test files, outside the dependencies and the browser suite. */
const TESTS = '{.github,api,eval,scripts,shared,src}/**/*.test.{ts,tsx,mjs}';
const NO_PAGE = /^\/\/ @vitest-environment node$/m;
const OWN = /^\/\/ @own-worker\b/m;
const MOCKS = /\bvi\.(?:mock|doMock|resetModules)\(/;

export function sharesWorkers(source: string): boolean {
  return NO_PAGE.test(source) && !MOCKS.test(source) && !OWN.test(source);
}

export function sharedWorkerFiles(root: string): string[] {
  return globSync(TESTS, { cwd: root })
    .filter((file) => sharesWorkers(readFileSync(`${root}/${file}`, 'utf8')))
    .sort();
}
