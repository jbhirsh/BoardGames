import {
  createContext,
  startTransition,
  use,
  useLayoutEffect,
  useRef,
  useState,
  ViewTransition,
  type ReactNode,
  type RefObject,
  type ViewTransitionInstance,
} from 'react';
import { flushSync } from 'react-dom';
import {
  canGlide,
  coversReady,
  fadeWhereItWas,
  isAtOnce,
  onScreenGames,
  readyNearScreen,
  slideIn,
  whenTransitionEnds,
} from './glide';
import { FilterResultsContext, type FilterResults } from '../context/filterContextValue';
import { useFilterResults } from '../context/useFilter';
import { pageArt } from '../data/deckIcons';
import { contentsKey, useKeepSectionInView } from '../hooks/useKeepSectionInView';
import { present } from '../../shared/must.ts';

/**
 * The move under way, drawn on its own before the change. React reads a layer's part from its last
 * draw. Not a transition type: the router's transition can take that.
 */
interface Move {
  /** The games on the screen as it starts. */
  stayed: ReadonlySet<string>;
  /** A sort, filter or search glides. Rows to cards flips. */
  kind: 'glide' | 'flip' | null;
  typing: boolean;
}
const STILL: Move = { stayed: new Set(), kind: null, typing: false };
const Moving = createContext<Move>(STILL);
const GameId = createContext<string | null>(null);

/** A game in the list, which glides to its new place when the list changes. */
export function Glides({ id, children }: { id: string; children: ReactNode }) {
  const { stayed, kind, typing } = use(Moving);
  const gliding = kind === 'glide';
  const own = gliding && stayed.has(id) ? 'glide' : 'none';
  // A leaving game fades where it was. An arriving one fades in with the page.
  // With no game on screen it needs a layer, or React starts no transition.
  const arrives = gliding && stayed.size === 0 ? 'glide' : 'none';
  const fade = (t: ViewTransitionInstance) => (own === 'glide' ? fadeWhereItWas(t, id, typing) : undefined);
  return (
    // `share` as well as `update`: grouping by type gives a game a new parent, which React calls a share.
    <ViewTransition
      name={`item-${id}`}
      default="none"
      enter={arrives}
      exit={own}
      update={own}
      share={own}
      onUpdate={fade}
      onShare={fade}
    >
      <GameId value={id}>{children}</GameId>
    </ViewTransition>
  );
}

/**
 * What takes the list's place when no game is left. React shows no move for a whole list.
 * So this starts the transition, and the page fades.
 */
export function StandIn({ children }: { children: ReactNode }) {
  const own = use(Moving).kind === 'glide' ? 'auto' : 'none';
  return (
    <ViewTransition default="none" enter={own} exit={own}>
      {children}
    </ViewTransition>
  );
}

/** A game's cover, which glides and grows between rows and cards. One outside `Glides` stays put. */
export function FlipCover({ children }: { children: ReactNode }) {
  const id = use(GameId);
  const { stayed, kind } = use(Moving);
  if (!id) return children;
  const own = kind === 'flip' && stayed.has(id) ? 'cover' : 'none';
  return (
    <ViewTransition
      name={`cover-${id}`}
      default="none"
      share={own}
      onShare={(t) => (own === 'cover' ? fadeWhereItWas(t, id, false, true) : undefined)}
    >
      {children}
    </ViewTransition>
  );
}

const slugs = (results: FilterResults) => results.filteredGames.map((g) => g.slug);

/** Whether the list the page shows should glide to the new one, rather than change at once. */
function needsGlide(held: FilterResults, live: FilterResults): boolean {
  const { state } = live;
  // Own and Want share no game.
  if (held === live || state.collection !== 'own' || held.state.collection !== 'own') return false;
  if (held.state.view !== state.view) return true;
  // The visitor's own sorting and filtering glides, as do a poll's games moving by their votes. An edit or fresh
  // data shows at once.
  if (contentsKey(held.state) === contentsKey(state)) {
    return state.sort.startsWith('votes') && slugs(held).join() !== slugs(live).join();
  }
  return held.state.sort !== state.sort || slugs(held).join() !== slugs(live).join();
}

/** A phone's Filters sheet, or any other dialog, would hide the move. */
const sheetOpen = () => document.querySelector('[role=dialog]') !== null;

/** Keeps the section's top in reach, in the same draw as the list's change. */
function KeepInView({ section, active }: { section: RefObject<HTMLElement | null>; active: boolean }) {
  useKeepSectionInView(section, active);
  return null;
}

interface Change {
  to: FilterResults;
  was: string[];
  move: Move;
}

/**
 * Gives the list inside the filtered results in a transition, so each game glides to its new place.
 * It holds the old list until the covers are ready and any sheet has closed.
 */
export default function GlidingResults({
  children,
  section,
  active,
}: {
  children: ReactNode;
  /** The section whose top stays in reach, and whether it is showing. */
  section: RefObject<HTMLElement | null>;
  active: boolean;
}) {
  const live = useFilterResults();
  const [held, setHeld] = useState(live);
  const [move, setMove] = useState(STILL);
  const box = useRef<HTMLDivElement>(null);
  const pending = !isAtOnce() && canGlide() && needsGlide(held, live);
  if (!pending && held !== live) setHeld(live);
  const shown = pending ? held : live;
  const change = useRef<Change | null>(null);
  // Counts the moves, so only the last one's end tidies up.
  const moves = useRef(0);

  useLayoutEffect(() => {
    if (!pending) return;
    let stale = false;
    const go = () => {
      const el = present(box.current);
      const kind = live.state.view !== held.state.view ? 'flip' : 'glide';
      const typing = live.state.search !== held.state.search;
      const stayed = onScreenGames(el);
      // As many of the new list's covers as are on the screen now, and two more.
      const first = live.filteredGames.slice(0, stayed.size + 2).flatMap((g) => pageArt(g, undefined) ?? []);
      void coversReady(first).then(() => {
        if (stale) return;
        readyNearScreen(el);
        const next = { stayed, kind, typing } as const;
        flushSync(() => setMove(next));
        // And in a task of its own, or React puts the glide on that small update instead.
        setTimeout(() => {
          if (stale) return;
          moves.current += 1;
          // The look of it, in index.css.
          document.documentElement.dataset.gliding = kind;
          document.documentElement.toggleAttribute('data-typing', typing);
          change.current = { to: live, was: slugs(held), move: next };
          startTransition(() => setHeld(live));
        });
      });
    };
    const stop = () => {
      stale = true;
    };
    if (!sheetOpen()) {
      go();
      return stop;
    }
    const closed = new MutationObserver(() => {
      if (sheetOpen()) return;
      closed.disconnect();
      requestAnimationFrame(go);
    });
    closed.observe(document.body, { childList: true });
    return () => {
      stop();
      closed.disconnect();
    };
  }, [pending, live, held]);

  // In the same draw as the new list, so the new picture has these.
  useLayoutEffect(() => {
    const made = change.current;
    if (made?.to !== shown) return;
    change.current = null;
    readyNearScreen(present(box.current));
    const { kind, stayed, typing } = made.move;
    if (kind === 'glide') slideIn(present(box.current), made.was, stayed, typing);
    // Drawn into the same new picture. Left on, the router's transition would glide the games again,
    // or take them to another route.
    setMove(STILL);
    const mine = moves.current;
    whenTransitionEnds(() => {
      if (moves.current !== mine) return;
      delete document.documentElement.dataset.gliding;
      document.documentElement.removeAttribute('data-typing');
    });
  }, [shown]);

  return (
    <FilterResultsContext value={shown}>
      <Moving value={move}>
        <div ref={box}>{children}</div>
        {/* After the list, so it measures the new one. */}
        <KeepInView section={section} active={active} />
      </Moving>
    </FilterResultsContext>
  );
}
