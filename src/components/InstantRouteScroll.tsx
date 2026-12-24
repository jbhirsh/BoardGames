import { useEffect, useLayoutEffect } from 'react';
import { useLocation } from 'react-router';

/**
 * Disables smooth scrolling while the router moves, or ScrollRestoration
 * glides and misses. Must render just before it, so this runs first; smooth
 * returns in a passive effect.
 */
export default function InstantRouteScroll() {
  const location = useLocation();
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.style.scrollBehavior = 'auto';
    // Read back to recalculate style now; else Chrome's scrollTo still sees
    // smooth.
    void getComputedStyle(html).scrollBehavior;
  }, [location]);
  useEffect(() => {
    document.documentElement.style.scrollBehavior = '';
  }, [location]);
  return null;
}
