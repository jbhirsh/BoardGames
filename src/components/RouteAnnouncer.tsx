import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router';

/** index.html's title, which shows while a page's code or data is still coming. */
const SITE = 'The Game Room';

/**
 * Tells a screen reader which page it has moved to, by its title, once the page has set one. Nothing on the first load,
 * which the browser announces itself, or when only the query changes.
 */
export default function RouteAnnouncer() {
  const { pathname } = useLocation();
  const [said, setSaid] = useState<{ at: string; title: string } | null>(null);
  const last = useRef(pathname);
  useEffect(() => {
    if (last.current === pathname) return;
    const say = () => {
      // Home's title is the site's name, so only there does it name the page.
      const title = document.title;
      if (title && (pathname === '/' || title !== SITE)) setSaid({ at: pathname, title });
    };
    say();
    const observer = new MutationObserver(say);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [pathname]);
  useEffect(() => {
    last.current = pathname;
  }, [pathname]);
  return (
    <div className="sr-only" aria-live="polite" aria-atomic="true" data-testid="route-announcer">
      {/* A new element for each page, so that two pages of the same name are each said. */}
      {said?.at === pathname && <span key={pathname}>{said.title}</span>}
    </div>
  );
}
