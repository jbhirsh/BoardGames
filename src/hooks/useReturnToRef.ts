import { useEffect, useRef, useState } from 'react';

/** Every link on the page that goes to `href`. A page's lines can share one. */
const linksTo = (href: string | null) =>
  [...document.querySelectorAll('a')].filter((a) => a.getAttribute('href') === href);

/** A tapped page ref: the scroll, the rulebooks it was in and opens, and which link it was. */
type TappedAt = { y: number; part?: string; to?: string; href: string | null; nth: number };

/** Scrolls back to where a page ref was tapped, and hands the ref the focus the arrow had. */
function goBack({ y, href, nth }: TappedAt) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  window.scrollTo({ top: y, behavior: reduced ? 'instant' : 'smooth' });
  linksTo(href)[nth]?.focus({ preventScroll: true });
}

/**
 * The way back after a page ref that opened another rulebook, whose tabs change with it: where it was tapped, kept
 * until the return arrow is used. Elsewhere the helper is still there, or one tap away.
 */
export function useReturnToRef(part: string | undefined, openPart: (part: string | undefined) => void) {
  const [from, setFrom] = useState<TappedAt | null>(null);
  const tapped = useRef<HTMLAnchorElement | null>(null);
  // Set while the arrow waits for its rulebook to be open again.
  const returning = useRef<typeof from>(null);
  // Another rulebook opened by hand leaves nowhere to go back to.
  if (from && from.to !== part && from.part !== part) setFrom(null);
  useEffect(() => {
    if (!returning.current || returning.current.part !== part) return;
    goBack(returning.current);
    returning.current = null;
  }, [part]);
  return {
    /** Keeps the link under a press, for `remember`. */
    capture: (e: { target: EventTarget }) => {
      tapped.current = (e.target as Element).closest('a');
    },
    /** A page ref is opening the rulebook `to`. */
    remember: (to: string | undefined) => {
      const link = tapped.current;
      const href = link?.getAttribute('href') ?? null;
      setFrom({ y: window.scrollY, part, to, href, nth: linksTo(href).findIndex((a) => a === link) });
    },
    /** The arrow's action, while there is somewhere to go back to. */
    onReturn:
      from && from.to === part && from.part !== part
        ? () => {
            setFrom(null);
            returning.current = from;
            openPart(from.part);
          }
        : null,
  };
}
