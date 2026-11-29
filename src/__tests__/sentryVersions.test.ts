// @vitest-environment node
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// @sentry/profiling-node pins @sentry/node and @sentry/core to its own
// exact version, so a profiler a release apart from the SDK would install a
// second copy of the SDK beside ours, and would run against that second
// copy, not ours (#354). Dependabot's one group bumps every @sentry/*
// package together; this holds them there.

interface Lock {
  packages: Record<string, { version: string; dependencies?: Record<string, string> }>;
}

const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8')) as T;
const manifest = read<{ dependencies: Record<string, string> }>('package.json');
const lock = read<Lock>('package-lock.json');

describe('@sentry/profiling-node', () => {
  it("asks for @sentry/node's version", () => {
    expect(manifest.dependencies['@sentry/profiling-node']).toBe(manifest.dependencies['@sentry/node']);
  });

  it("is installed at @sentry/node's exact version, and needs that same version", () => {
    const node = lock.packages['node_modules/@sentry/node'].version;
    const profiler = lock.packages['node_modules/@sentry/profiling-node'];
    expect(profiler.version).toBe(node);
    expect(profiler.dependencies?.['@sentry/node']).toBe(node);
  });

  it('shares the one copy of the SDK', () => {
    const nested = Object.keys(lock.packages).filter((path) =>
      /^node_modules\/@sentry\/profiling-node\/node_modules\/@sentry\//.test(path),
    );
    expect(nested).toEqual([]);
  });
});
