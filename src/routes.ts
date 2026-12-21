// The app's pages, by the path each is routed at: main.tsx builds its router
// from appRoutes(), and src/instrument.ts names each page load and
// navigation's trace by routeName(), the route's pattern rather than the
// address (`/rules/:slug/:part?`, not `/rules/catan`), so every visit to a
// page shares a name and no address's parameters reach Sentry (#354).
// React Router's own matchRoutes picks the route, over the same list the
// router uses, so the two can't disagree. Nothing of Sentry's here: this is
// in the bundle every visit downloads.

import type { ReactNode } from 'react';
import { matchRoutes, type RouteObject } from 'react-router';

/** Each page's path. */
export const ROUTES = {
  home: '/',
  rules: '/rules/:slug/:part?',
  score: '/score/:slug/:part?',
  timer: '/timer/:slug',
  first: '/first/:slug?',
  wordChecker: '/word-checker',
  signIn: '/sign-in',
  approve: '/approve',
  deny: '/deny',
  poll: '/poll/:id',
  wish: '/wish/:id',
  plays: '/plays',
  notFound: '*',
} as const;

type Page = keyof typeof ROUTES;

/** The router's routes: each page's element at its path, under the frame every page shares. */
export function appRoutes(frame: Omit<RouteObject, 'children' | 'index' | 'path'>, pages: Record<Page, ReactNode>) {
  const children = (Object.keys(ROUTES) as Page[]).map((page) => ({ path: ROUTES[page], element: pages[page] }));
  return [{ ...frame, children }] satisfies RouteObject[];
}

// The same routes with no elements, for matching alone.
const bare: RouteObject[] = appRoutes(
  {},
  Object.fromEntries(Object.keys(ROUTES).map((page) => [page, null])) as Record<Page, null>,
);

/** The pattern of the route a path is on, such as `/rules/:slug/:part?`; the not-found page's `*` for any other. */
export function routeName(pathname: string): string {
  const match = matchRoutes(bare, pathname)?.at(-1);
  return match?.route.path ?? ROUTES.notFound;
}
