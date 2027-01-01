import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
} from 'react';
import type { Game } from '../data/types';
import { useFilter } from '../context/useFilter';
import { useWishlistItems } from '../context/useWishlistItems';
import { useGames } from '../context/useGames';
import { useFilteredWishlist } from '../context/useFilteredWishlist';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { focusTarget } from '../client/focus';
import { atOnce } from './glide';
import { useRowTurn } from './useRowTurn';
import { ownCovers, wantCovers, SECONDS_PER_COVER, STILL_COUNT, type HeroCover } from '../utils/heroCovers';
import { PauseIcon, PlayIcon } from './Icons';
import { must, present } from '../../shared/must.ts';

// On-screen covers load with the page; others after settle, as lazy
// clipped ones flash blank. data-warm marks all requested (screenshot
// tests wait).
const EAGER = 8;
const WARM_MS = 1500;
// How far a press must move sideways before it drags the row rather than
// clicking the cover under it.
const DRAG_PX = 5;
// A poll can hold a few games. Its row repeats them until a lap outspans a desktop screen.
const POLL_LAP = 24;

/** A press, down to up: start, then drag once far enough. */
interface Press {
  id: number;
  x: number;
  drag?: { anim: Animation; time: number; half: number; lap: number; dx: number };
}

/**
 * Takes the reader to a game's card or row under the sticky bar, focused
 * with a brief ring. Missing cards fall back to the section.
 */
function jumpTo(anchor: string) {
  const target = document.getElementById(anchor);
  const landing = target ?? present(document.getElementById('collection'));
  landing.scrollIntoView({ block: 'start' });
  focusTarget(landing, target ? 'item' : 'title', { preventScroll: true });
  if (!target) return;
  target.classList.remove('jump-arrive');
  // Read layout so the ring starts over when the same cover is clicked twice.
  void target.offsetWidth;
  target.classList.add('jump-arrive');
  target.addEventListener('animationend', () => target.classList.remove('jump-arrive'), { once: true });
}

/** The reel's classes: still, or bled to the gutters, and the states that hold its animation. */
function reelClass({
  still,
  paused,
  idle,
  held,
  dragging,
}: Record<'still' | 'paused' | 'idle' | 'held' | 'dragging', boolean>) {
  return [
    'hero-reel group/reel relative mt-3 flow-root data-turned:pointer-events-none data-turned:z-999 [--cover-gap:8px] [--cover-r:11px] [--cover:48px] [--reel-fade:clamp(40px,12vw,200px)] col-span-full sm:mt-0 sm:[--cover-gap:14px] sm:[--cover-r:16px] sm:[--cover:80px]',
    still ? 'hero-reel--still' : '-mx-gutter',
    paused && 'is-paused',
    idle && 'is-idle',
    held && 'is-held',
    dragging && 'is-dragging',
  ]
    .filter(Boolean)
    .join(' ');
}

/**
 * The hero's covers, drawn twice to loop; screen readers and Tab skip the copy.
 * - One Tab stop. Holds on hover, press, focus, off screen, or paused (WCAG 2.2.2).
 * - Turns to an open game (useRowTurn).
 */
export default function CoverCarousel({ want, games }: { want: boolean; games?: readonly Game[] }) {
  const { dispatch, filteredGames } = useFilter();
  const { items } = useWishlistItems();
  // Empty until the games query brings the collection: the row waits, empty.
  const { collection } = useGames();
  const filteredWishlist = useFilteredWishlist();
  const still = useMediaQuery(REDUCED_MOTION);
  const [paused, setPaused] = useState(false);
  const [idle, setIdle] = useState(false);
  const [warm, setWarm] = useState(false);
  const [held, setHeld] = useState(false);
  const [dragging, setDragging] = useState(false);
  // The cover the row's Tab stop is on: the last one a key moved to.
  const [active, setActive] = useState(0);
  // The cover whose hidden twin stands in (see reveal), by id, so rebuilds
  // ring no other.
  const [twin, setTwin] = useState<string | null>(null);
  const reelRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  // Set as a drag is let go, so the click that follows doesn't open a game.
  const dragged = useRef(false);

  // Every cover is asked for before the row turns, or a far one flashes blank.
  useRowTurn(reelRef, trackRef, still, () => setWarm(true));

  // Two fingers sideways on a trackpad wind the row, as a drag does. It needs its own listener.
  // React's wheel handlers are passive, so they can't stop the page going back and forward.
  useEffect(() => {
    const view = present(viewRef.current);
    if (still) return;
    const wheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return;
      const track = present(trackRef.current);
      // jsdom has no animations.
      const anim = 'getAnimations' in track ? track.getAnimations()[0] : undefined;
      if (!anim) return;
      e.preventDefault();
      const half = track.scrollWidth / 2;
      const lap = Number(present(anim.effect).getComputedTiming().duration);
      const t = Number(anim.currentTime) - (e.deltaX / half) * lap;
      anim.currentTime = ((t % lap) + lap) % lap;
    };
    view.addEventListener('wheel', wheel, { passive: false });
    return () => view.removeEventListener('wheel', wheel);
  }, [still]);

  const covers = useMemo(
    () => (want ? wantCovers(items) : ownCovers(games ?? collection)),
    [want, items, games, collection],
  );
  // Reduced motion: a still row of the first few, with nothing to pause.
  const shown = still ? covers.slice(0, STILL_COUNT) : covers;
  const stop = Math.min(active, shown.length - 1);
  // A moving lap: the covers once, or a poll's few over again. Repeats are skipped like the hidden copy.
  const times = games && !still && shown.length > 0 ? Math.ceil(POLL_LAP / shown.length) : 1;
  const lapCovers = times === 1 ? shown : Array.from({ length: times }, () => shown).flat();

  // Off screen or in a hidden tab there is no one to see it move.
  useEffect(() => {
    if (still) return;
    let offscreen = false;
    const update = () => setIdle(offscreen || document.hidden);
    const io = new IntersectionObserver(([entry]) => {
      offscreen = !must(entry).isIntersecting;
      update();
    });
    io.observe(present(reelRef.current));
    document.addEventListener('visibilitychange', update);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', update);
    };
  }, [still]);

  useEffect(() => {
    const timer = setTimeout(() => setWarm(true), WARM_MS);
    return () => clearTimeout(timer);
  }, []);

  const show = (cover: HeroCover) => {
    // Filtered-out games lack cards: clear filters like Clear all,
    // keeping view and list.
    const listed = want
      ? filteredWishlist.some((w) => w.id === cover.id)
      : filteredGames.some((g) => g.slug === cover.id);
    // No glide: the card has to be there to jump to.
    if (!listed) atOnce(() => dispatch({ type: 'CLEAR_ALL' }));
    jumpTo(cover.anchor);
  };

  // A Tabbed cover may be off screen or faded: wind the focus-paused
  // animation to center it. Not for click focus, or the row jumps between
  // press and release, losing the click.
  const reveal = (e: FocusEvent<HTMLElement>) => {
    const anim = (present(trackRef.current) as Partial<Element>).getAnimations?.()[0];
    if (!anim || !e.currentTarget.matches(':focus-visible')) return;
    const li = present(e.currentTarget.parentElement);
    const view = present(viewRef.current).getBoundingClientRect();
    const box = li.getBoundingClientRect();
    // The faded ends: the reel's --reel-fade, clamp(40px, 12vw, 200px), on a
    // row as wide as the screen.
    const fade = Math.min(200, Math.max(40, view.width * 0.12));
    if (box.left >= view.left + fade && box.right <= view.right - fade) return;
    const half = present(trackRef.current).scrollWidth / 2;
    const offset = li.offsetLeft + li.offsetWidth / 2 - view.width / 2;
    const lap = Number(present(anim.effect).getComputedTiming().duration);
    anim.currentTime = ((((-offset % half) + half) % half) / half) * lap;
    // The row can't center a start cover, so its twin shows, ringed. Focus stays, as screen readers skip
    // copies.
    if (offset < 0) setTwin(must(shown[[...present(li.parentElement).children].indexOf(li)]).id);
  };

  // A press holds the row for a click; moving sideways drags the
  // animation with the pointer.
  const grab = (e: PointerEvent<HTMLDivElement>) => {
    // Control-click is a right-click on a Mac: its menu can swallow the
    // release, which would leave the row held.
    if (!e.isPrimary || e.button !== 0 || e.ctrlKey) return;
    press.current = { id: e.pointerId, x: e.clientX };
    setHeld(true);
  };

  const drag = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p?.id !== e.pointerId) return;
    if (!p.drag) {
      if (Math.abs(e.clientX - p.x) < DRAG_PX) return;
      // Missing for the frame between finishing, played backwards, and
      // being wound round (turn, below): the next move starts the drag.
      const anim = present(trackRef.current).getAnimations()[0];
      if (!anim) return;
      const half = present(trackRef.current).scrollWidth / 2;
      const lap = Number(present(anim.effect).getComputedTiming().duration);
      p.drag = { anim, time: Number(anim.currentTime), half, lap, dx: 0 };
      // Keep the drag off-row, and drop the press's focus, which would
      // hold the row.
      e.currentTarget.setPointerCapture(e.pointerId);
      if (e.currentTarget.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      setDragging(true);
    }
    const { anim, time, half, lap } = p.drag;
    p.drag.dx = e.clientX - p.x;
    const t = time + (p.drag.dx / half) * lap;
    // Past a lap's end it wraps to the other copy's covers: no jump.
    anim.currentTime = ((t % lap) + lap) % lap;
  };

  const release = (e: PointerEvent<HTMLDivElement>) => {
    const p = press.current;
    if (p?.id !== e.pointerId) return;
    press.current = null;
    setHeld(false);
    setDragging(false);
    if (!p.drag) return;
    turn(p.drag.anim, p.drag.dx);
    if (e.type !== 'pointerup') return;
    // The click follows release in the same task; off-row, don't let the
    // flag swallow the next keyboard click.
    dragged.current = true;
    setTimeout(() => {
      dragged.current = false;
    });
  };

  // Let go, it glides as pulled, until pulled back or Own/Want switches.
  // Reversed, it would finish at lap start, so wrap to the lap's end.
  const turn = (anim: Animation, dx: number) => {
    if (dx === 0) return;
    anim.playbackRate = dx > 0 ? 1 : -1;
    anim.onfinish = () => {
      anim.currentTime = Number(present(anim.effect).getComputedTiming().duration);
    };
  };

  // A press leaving before drag distance never sees its release: let go
  // now.
  const leave = (e: PointerEvent<HTMLDivElement>) => {
    if (!press.current?.drag) release(e);
  };

  const swallow = (e: MouseEvent<HTMLDivElement>) => {
    if (!dragged.current) return;
    dragged.current = false;
    e.preventDefault();
    e.stopPropagation();
  };

  const move = (e: KeyboardEvent<HTMLElement>, i: number) => {
    const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: shown.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    const next = (to + shown.length) % shown.length;
    setActive(next);
    must(present(e.currentTarget.closest('ul')).querySelectorAll<HTMLElement>('.hero-reel-cover')[next]).focus();
  };

  const list = (copy: boolean) => (
    <ul
      className={`hero-reel-list flex gap-(--cover-gap) ${still ? 'flex-1 justify-center' : 'pr-(--cover-gap)'}`}
      aria-label={copy ? undefined : want ? 'Wishlist covers' : 'Collection covers'}
      aria-hidden={copy || undefined}
      data-warm={(!copy && warm) || undefined}
    >
      {lapCovers.map((c, i) => {
        const hidden = copy || i >= shown.length;
        return (
          <li
            key={`${c.id}-${Math.floor(i / shown.length)}`}
            aria-hidden={(!copy && i >= shown.length) || undefined}
            data-anchor={c.anchor}
            className={`group/cover relative w-(--cover) origin-bottom after:pointer-events-none after:absolute after:inset-0 after:rounded-(--cover-r) after:bg-black after:opacity-(--dark,0) after:content-[''] ${still ? 'min-w-0 flex-[0_1_var(--cover)] max-sm:nth-[n+7]:hidden' : 'flex-none'}`}
          >
            <button
              type="button"
              className={`hero-reel-cover block w-full rounded-(--cover-r) [transition:transform_0.15s] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-blue data-twin-focused:outline-2 data-twin-focused:outline-offset-3 data-twin-focused:outline-blue can-hover:group-hover/cover:transform-[translateY(-3px)] ${dragging ? 'cursor-grabbing' : 'cursor-pointer'}`}
              aria-label={`Show ${c.name} in the list`}
              title={c.name}
              tabIndex={hidden || i !== stop ? -1 : 0}
              onClick={() => show(c)}
              // A click on the hidden copy mustn't leave focus inside it.
              onMouseDown={hidden ? (e) => e.preventDefault() : undefined}
              onFocus={hidden ? undefined : reveal}
              onBlur={hidden ? undefined : () => setTwin(null)}
              data-twin-focused={copy && c.id === twin ? '' : undefined}
              onKeyDown={hidden ? undefined : (e) => move(e, i)}
            >
              <img
                className="block aspect-[1] h-auto w-full rounded-(--cover-r) bg-art-matte object-contain shadow-(--shadow-cover-sm) filter-(--art-dim) sm:shadow-(--shadow-cover)"
                src={c.img}
                alt=""
                width={120}
                height={120}
                decoding="async"
                draggable={false}
                loading={warm || (!copy && i < EAGER) ? undefined : 'lazy'}
              />
            </button>
          </li>
        );
      })}
    </ul>
  );

  const lap = {
    '--reel-lap': `${(still ? covers.length : covers.length * times) * SECONDS_PER_COVER}s`,
  } as CSSProperties;
  const classes = reelClass({ still, paused, idle, held, dragging });

  return (
    <div ref={reelRef} className={classes} style={lap}>
      {/*
       * First in Tab order, a glass button over the row's right end. Only once covers exist, else they arrive
       * behind the keyboard.
       */}
      {!still && shown.length > 0 && (
        <button
          type="button"
          className="absolute top-1/2 right-gutter z-1 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[50%] border border-on-fill/30 bg-black/35 text-on-fill shadow-(--shadow-md) backdrop-blur-[12px] backdrop-saturate-150 [transition:background-color_0.15s] group-data-turned/reel:opacity-0 before:absolute before:-inset-1.5 before:rounded-[50%] before:content-[''] hover:bg-black/50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue"
          aria-label={paused ? 'Play cover carousel' : 'Pause cover carousel'}
          title={paused ? 'Play' : 'Pause'}
          onClick={() => setPaused((p) => !p)}
        >
          {paused ? <PlayIcon /> : <PauseIcon />}
        </button>
      )}
      <div
        ref={viewRef}
        className={`hero-reel-view group/view select-none ${
          still
            ? 'overflow-visible'
            : `-mt-1.5 -mb-3.5 touch-pan-y touch-pinch-zoom overflow-clip mask-[linear-gradient(90deg,transparent,var(--color-black)_var(--reel-fade),var(--color-black)_calc(100%-var(--reel-fade)),transparent)] pt-1.5 pb-3.5 group-data-turned/reel:-mt-5 group-data-turned/reel:-mb-10 group-data-turned/reel:pt-5 group-data-turned/reel:pb-10 sm:-mt-3 sm:-mb-8 sm:pt-3 sm:pb-8 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`
        }`}
        {...(!still && {
          onPointerDown: grab,
          onPointerMove: drag,
          onPointerUp: release,
          onPointerCancel: release,
          onPointerLeave: leave,
          onClickCapture: swallow,
        })}
      >
        {/* Keyed on the list, so a switch starts the new row from its first cover. */}
        <div
          ref={trackRef}
          className={`hero-reel-track relative flex will-change-transform group-focus-within/view:[animation-play-state:paused] can-hover:hover:[animation-play-state:paused] [body:has([aria-modal=true])_&]:[animation-play-state:paused] ${still ? 'w-auto' : 'w-max animate-hero-reel'} ${paused || idle || held ? '[animation-play-state:paused]' : ''}`}
          key={want ? 'want' : 'own'}
        >
          {list(false)}
          {!still && list(true)}
        </div>
      </div>
    </div>
  );
}
