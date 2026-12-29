// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { appRoutes, ROUTES, routeName } from '../routes';

// The route list (src/routes.ts): the router main.tsx builds from it, and
// the names src/instrument.ts gives each page's traces from it.

describe('the route list', () => {
  it("puts each page's element at its path, under the shared frame", () => {
    const frame = { id: 'frame' };
    const pages = Object.fromEntries(Object.keys(ROUTES).map((page) => [page, `<${page}>`])) as Record<
      keyof typeof ROUTES,
      string
    >;
    const [root, ...rest] = appRoutes(frame, pages);
    expect(rest).toEqual([]);
    expect(root.id).toBe('frame');
    expect(root.children.map(({ path, element }) => [path, element])).toEqual(
      Object.entries(ROUTES).map(([page, path]) => [path, `<${page}>`]),
    );
  });

  it.each([
    ['/', '/'],
    ['/rules/catan', '/rules/:slug/:part?'],
    ['/rules/catan/seafarers', '/rules/:slug/:part?'],
    ['/score/card-deck/hearts', '/score/:slug/:part?'],
    ['/timer/poetry-for-neanderthals', '/timer/:slug'],
    ['/first', '/first/:slug?'],
    ['/first/catan', '/first/:slug?'],
    ['/sign-in', '/sign-in'],
    ['/approve', '/approve'],
    ['/deny', '/deny'],
    ['/poll/0123456789abcdef', '/poll/:id'],
    ['/wish/splendor', '/wish/:id'],
    ['/plays', '/plays'],
    ['/stats', '/stats'],
    ['/shelf', '/shelf'],
    ['/campaign/hogwarts-battle', '/campaign/hogwarts-battle'],
    ['/campaign/catan', '*'],
    ['/timer', '*'],
    ['/rules', '*'],
    ['/rules/catan/seafarers/more', '*'],
    ['/nowhere', '*'],
  ])('names %s by its route, %s', (path, name) => {
    expect(routeName(path)).toBe(name);
  });
});
