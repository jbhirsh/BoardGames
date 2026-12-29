// Pages by route: main.tsx builds the router from appRoutes(). instrument.ts names traces by
// routeName()'s pattern, keeping parameters from Sentry (#354). matchRoutes over the router's list
// keeps them agreeing. No Sentry here: every visit downloads this.

import type { ReactNode } from 'react';
import { matchRoutes, type RouteObject } from 'react-router';

/** Each page's path. */
export const ROUTES = {
  home: '/',
  rules: '/rules/:slug/:part?',
  score: '/score/:slug/:part?',
  timer: '/timer/:slug',
  first: '/first/:slug?',
  signIn: '/sign-in',
  approve: '/approve',
  deny: '/deny',
  poll: '/poll/:id',
  wish: '/wish/:id',
  plays: '/plays',
  stats: '/stats',
  shelf: '/shelf',
  campaign: '/campaign/hogwarts-battle',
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
