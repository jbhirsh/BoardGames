// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';

// e2e/readme.shots.ts retakes README pictures (readme-screenshots.yml) into
// docs/screenshots/. The lists must match: extra pictures go stale, extra
// shots waste runs.
const read = (file: string) => readFileSync(file, 'utf-8');

const linked = (readme: string) =>
  [...new Set([...readme.matchAll(/docs\/screenshots\/([\w-]+)\.png/g)].map((m) => m[1]))].sort();

const taken = (spec: string) => [...spec.matchAll(/shot\(page, '([\w-]+)'\)/g)].map((m) => m[1]).sort();

describe('the README screenshots', () => {
  it('are exactly the shots e2e/readme.shots.ts takes', () => {
    const shots = taken(read('e2e/readme.shots.ts'));
    expect(shots.length).toBeGreaterThan(0);
    expect(linked(read('README.md'))).toEqual(shots);
  });

  it('read both lists the way the files write them', () => {
    expect(linked('![a](docs/screenshots/b-c.png) ![d](docs/screenshots/b-c.png) docs/other.png')).toEqual(['b-c']);
    expect(taken("await shot(page, 'z');\nawait shot(page, 'a-b');")).toEqual(['a-b', 'z']);
  });
});
