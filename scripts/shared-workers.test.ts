// @vitest-environment node
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { sharedWorkerFiles, sharesWorkers } from './shared-workers.ts';

const PAGELESS = '// @vitest-environment node\n';

describe('sharesWorkers', () => {
  it('takes a file with no page that mocks no module', () => {
    expect(sharesWorkers(`${PAGELESS}const spy = vi.fn();`)).toBe(true);
  });

  it.each(['vi.mock(', 'vi.doMock(', 'vi.resetModules('])('leaves out a file that calls %s)', (call) => {
    expect(sharesWorkers(`${PAGELESS}${call}'x');`)).toBe(false);
  });

  it('leaves out a file that asks for its own worker', () => {
    expect(sharesWorkers(`${PAGELESS}// @own-worker: it reads the first request's flag.`)).toBe(false);
  });

  it('leaves out a file with a page', () => {
    expect(sharesWorkers("import { render } from '@testing-library/react';")).toBe(false);
  });

  it('finds this file among the repository’s', () => {
    const files = sharedWorkerFiles(fileURLToPath(new URL('..', import.meta.url)));
    expect(files).toContain('scripts/dev-api.test.ts');
    expect(files).not.toContain('src/__tests__/sentry.test.ts');
    expect(files.length).toBeGreaterThan(100);
  });
});
