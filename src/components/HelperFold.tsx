import { useEffect, type ReactNode, type RefObject } from 'react';
import { Link, useLocation, useNavigate, type Location } from 'react-router';
import { GrowIcon } from './TimerIcons';

type HelperLocation = Location<Record<string, unknown> | null>;

/** The arrows to the full page. Back returns to the rules with `reopen` asked for. */
export function FullPageLink({
  to,
  state,
  reopen,
  label,
}: {
  to: string;
  state: unknown;
  reopen: string;
  label: string;
}) {
  const location = useLocation() as HelperLocation;
  const navigate = useNavigate();
  return (
    <Link
      to={to}
      state={state}
      // 44px itself, to match the header button beside it.
      className="grid size-11 flex-none place-items-center rounded-full text-text2 focus-visible:outline-2 focus-visible:outline-blue can-hover:hover:bg-bg3"
      aria-label={label}
      onClick={(e) => {
        if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        void (async () => {
          await navigate(location.pathname + location.search, {
            replace: true,
            state: { ...location.state, helper: reopen },
            preventScrollReset: true,
          });
          await navigate(to, { state });
        })();
      }}
    >
      <GrowIcon />
    </Link>
  );
}

/**
 * Scrolls its tab, never the page, to show a card just opened. A tall one starts at the top. It goes
 * beside the card's lazy content, so it runs once that has drawn.
 */
export function ShowInTab({ card }: { card: RefObject<HTMLElement | null> }) {
  useEffect(() => {
    const el = card.current;
    const tab = el?.closest('[data-helper-panel]');
    if (!el || !tab) return;
    const inner = el.getBoundingClientRect();
    const outer = tab.getBoundingClientRect();
    // Down only as far as the card's end asks, and never past its top. Up to its top when that is above.
    const by = Math.min(inner.top - outer.top, Math.max(0, inner.bottom - outer.bottom));
    if (by) tab.scrollBy(0, by);
  }, [card]);
  return null;
}

/** A card's words while its page's code loads. */
export function FoldLoading({ children }: { children: ReactNode }) {
  return <p className="text-[14px] text-text2">{children}</p>;
}
