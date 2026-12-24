// @vitest-environment node
import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { ROUTES, routeName } from '../routes';

// routeName over any address's path, which comes from the browser.

const patterns: string[] = Object.values(ROUTES);
const segment = fc.stringMatching(/^[A-Za-z0-9._~%-]{1,20}$/);

describe('routeName, for any path', () => {
  it("never throws, and answers one of the route list's patterns, never the path itself", async () => {
    await fc.assert(
      fc.property(fc.oneof(fc.webPath(), fc.string()), (path) => {
        expect(patterns).toContain(routeName(path));
      }),
    );
  });

  it("names any game's rules or score pad by the pattern, whatever its slug", async () => {
    await fc.assert(
      fc.property(fc.constantFrom('rules', 'score'), segment, fc.option(segment), (page, slug, part) => {
        fc.pre(slug !== '.' && slug !== '..' && part !== '.' && part !== '..');
        const path = `/${page}/${slug}${part === null ? '' : `/${part}`}`;
        expect(routeName(path)).toBe(ROUTES[page === 'rules' ? 'rules' : 'score']);
      }),
    );
  });
});
