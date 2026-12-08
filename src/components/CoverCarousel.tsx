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
import { flushSync } from 'react-dom';
import { useFilter } from '../context/useFilter';
import { useWishlistItems } from '../context/useWishlistItems';
import { useGames } from '../context/useGames';
import { useFilteredWishlist } from '../context/useFilteredWishlist';
import { REDUCED_MOTION, useMediaQuery } from '../hooks/useMediaQuery';
import { focusTarget } from '../client/focus';
import { ownCovers, wantCovers, SECONDS_PER_COVER, STILL_COUNT, type HeroCover } from '../utils/heroCovers';
import { PauseIcon, PlayIcon } from './Icons';

// The first covers on screen load with the page. The rest wait (lazy)
// until it has settled, then all load: a lazy image in the clipped row
// only starts once it is already gliding into view, and would show its
// blank matte for a moment. The row's list carries data-warm once they
// have all been asked for, which the screenshot tests wait on.
const EAGER = 8;
const WARM_MS = 1500;
// How far a press must move sideways before it drags the row rather than
// clicking the cover under it.
const DRAG_PX = 5;

/** A press on the row, from pointer down to up: where it began and, once it has moved far enough, the drag. */
interface Press {
  id: number;
  x: number;
  drag?: { anim: Animation; time: number; half: number; lap: number; dx: number };
}

/**
 * Takes the reader to a game's card or row: scrolled to the top of the
 * view, under the sticky bar (their scroll-margin), with focus on its name
 * or its row's toggle so a keyboard user carries on from there, and a
 * brief ring to show which one it is. Should its card not be on the page,
 * the section itself stands in. (The wishlist's covers are the games
 * query's entries, so none shows before the entries can render.)
 */
function jumpTo(anchor: string) {
  const target = document.getElementById(anchor);
  const landing = target ?? document.getElementById('collection')!;
  landing.scrollIntoView({ block: 'start' });
  focusTarget(landing, target ? 'item' : 'title', { preventScroll: true });
  if (!target) return;
  target.classList.remove('jump-arrive');
  // Read layout so the ring starts over when the same cover is clicked twice.
  void target.offsetWidth;
  target.classList.add('jump-arrive');
  target.addEventListener('animationend', () => target.classList.remove('jump-arrive'), { once: true });
}

/**
 * The hero's covers, gliding sideways in an endless row: every game in the
 * collection, or on the wishlist while the Own/Want toggle shows it. The
 * row is drawn twice side by side and slid left by one copy's width, so
 * the loop never jumps; the second copy is hidden from screen readers and
 * the Tab order, so each game is met once. Each cover takes the reader to
 * its game in the list below. The row is one Tab stop, as a toolbar is,
 * with the arrow keys (and Home, End) between its covers, so the filters
 * stay a few Tabs from the top rather than thirty.
 *
 * It holds still while the pointer is on a cover (not merely near one,
 * in the gaps or the room around the row), while pressed, while a cover
 * has focus, while off screen or in a background tab, and for good with
 * its pause button (WCAG 2.2.2). The row can be dragged sideways, by
 * mouse or finger, to wind it back or on; let go, it glides on from
 * there, the way it was pulled: pulled right, it turns to glide right
 * until pulled left again (or a switch between Own and Want starts the
 * new row afresh). A press that hardly moves is still a click on its
 * cover. For
 * people who ask for less motion it doesn't move at all: the list's first
 * STILL_COUNT covers (the favourites, in Own mode; the list shows five on a
 * phone) stand in a still row, as the shelf did, and there is nothing to
 * pause or drag. A lap takes SECONDS_PER_COVER a cover, and the row's ends
 * fade (the reel's --reel-fade). A cover whose game the filters hide clears
 * them first, so it has a card or row to land on.
 */
export default function CoverCarousel({ want }: { want: boolean }) {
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
  // The cover whose hidden twin stands in for it on screen (see reveal), by
  // id, so a row rebuilt under it can't ring another cover.
  const [twin, setTwin] = useState<string | null>(null);
  const reelRef = useRef<HTMLDivElement>(null);
  const viewRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const press = useRef<Press | null>(null);
  // Set as a drag is let go, so the click that follows doesn't open a game.
  const dragged = useRef(false);

  const covers = useMemo(() => (want ? wantCovers(items) : ownCovers(collection)), [want, items, collection]);
  const shown = still ? covers.slice(0, STILL_COUNT) : covers;
  const stop = Math.min(active, shown.length - 1);

  // Off screen or in a hidden tab there is no one to see it move.
  useEffect(() => {
    if (still) return;
    let offscreen = false;
    const update = () => setIdle(offscreen || document.hidden);
    const io = new IntersectionObserver(([entry]) => {
      offscreen = !entry.isIntersecting;
      update();
    });
    io.observe(reelRef.current!);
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
    // A game the filters hide has no card to go to: clear them (as the
    // bar's Clear all does, keeping the view and the list) so it has one.
    const listed = want
      ? filteredWishlist.some((w) => w.id === cover.id)
      : filteredGames.some((g) => g.slug === cover.id);
    if (!listed) flushSync(() => dispatch({ type: 'CLEAR_ALL' }));
    jumpTo(cover.anchor);
  };

  // A cover Tabbed to may be off the visible stretch, or under its faded
  // ends. The row can't scroll (it clips), so wind the animation, which
  // focus has paused, to the time that puts the cover in the middle. Not
  // for a click's focus, though: the row would jump out from under the
  // pointer between press and release, and the click would go nowhere.
  //
  // The row only ever sits up to a copy's width left of where it starts, so
  // a cover near the start of the list can't itself be brought to the
  // middle: its twin in the hidden copy is, a copy's width further on, and
  // the cover with focus is left off the screen. Its twin then wears the
  // focus ring, so the keyboard's place shows where the cover is seen
  // (focus itself stays put, for screen readers, which don't see the copy).
  const reveal = (e: FocusEvent<HTMLElement>) => {
    const anim = trackRef.current!.getAnimations?.()[0];
    if (!anim || !e.currentTarget.matches(':focus-visible')) return;
    const li = e.currentTarget.parentElement!;
    const view = viewRef.current!.getBoundingClientRect();
    const box = li.getBoundingClientRect();
    // The faded ends: the reel's --reel-fade, clamp(40px, 12vw, 200px), on a
    // row as wide as the screen.
    const fade = Math.min(200, Math.max(40, view.width * 0.12));
    if (box.left >= view.left + fade && box.right <= view.right - fade) return;
    const half = trackRef.current!.scrollWidth / 2;
    const offset = li.offsetLeft + li.offsetWidth / 2 - view.width / 2;
    const lap = Number(anim.effect!.getComputedTiming().duration);
    anim.currentTime = ((((offset % half) + half) % half) / half) * lap;
    if (offset < 0) setTwin(shown[[...li.parentElement!.children].indexOf(li)].id);
  };

  // A press holds the row still, so the cover under it stays put for a
  // click; moved far enough sideways, it becomes a drag that winds the
  // animation with the pointer: a pixel right sets the row a pixel right.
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
      const anim = trackRef.current!.getAnimations()[0];
      if (!anim) return;
      const half = trackRef.current!.scrollWidth / 2;
      const lap = Number(anim.effect!.getComputedTiming().duration);
      p.drag = { anim, time: Number(anim.currentTime), half, lap, dx: 0 };
      // Keep the drag when the pointer strays off the row, and let go of
      // the focus the press gave its cover, which would hold the row still
      // after the drag.
      e.currentTarget.setPointerCapture(e.pointerId);
      if (e.currentTarget.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      setDragging(true);
    }
    const { anim, time, half, lap } = p.drag;
    p.drag.dx = e.clientX - p.x;
    const t = time - (p.drag.dx / half) * lap;
    // Wound past either end of a lap, it comes round to the same covers
    // in the other copy, so the loop never jumps.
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
    // The click comes straight after the pointer's release, in the same
    // task; if it lands outside the row, the flag mustn't outlive it and
    // swallow the next click from the keyboard.
    dragged.current = true;
    setTimeout(() => {
      dragged.current = false;
    });
  };

  // Let go, the row glides on the way it was pulled. Played backwards, the
  // animation would finish on reaching the start of its first lap: it
  // comes round to the end of the lap instead, where the covers are the
  // same, and carries on.
  const turn = (anim: Animation, dx: number) => {
    if (dx === 0) return;
    anim.playbackRate = dx > 0 ? -1 : 1;
    anim.onfinish = () => {
      anim.currentTime = Number(anim.effect!.getComputedTiming().duration);
    };
  };

  // A press that leaves the row before it has moved far enough to drag
  // has its release out of reach: let go of the row now.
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
    e.currentTarget.closest('ul')!.querySelectorAll<HTMLElement>('.hero-reel-cover')[next].focus();
  };

  const list = (copy: boolean) => (
    <ul
      className={`hero-reel-list flex gap-(--cover-gap) ${still ? 'flex-1 justify-center' : 'pr-(--cover-gap)'}`}
      aria-label={copy ? undefined : want ? 'Wishlist covers' : 'Collection covers'}
      aria-hidden={copy || undefined}
      data-warm={(!copy && warm) || undefined}
    >
      {shown.map((c, i) => (
        <li
          key={c.id}
          className={`group/cover w-(--cover) ${still ? 'min-w-0 flex-[0_1_var(--cover)] max-sm:nth-[n+7]:hidden' : 'flex-none'}`}
        >
          <button
            type="button"
            className={`hero-reel-cover block w-full rounded-(--cover-r) [transition:transform_0.15s] focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-blue data-twin-focused:outline-2 data-twin-focused:outline-offset-3 data-twin-focused:outline-blue can-hover:group-hover/cover:transform-[translateY(-3px)] ${dragging ? 'cursor-grabbing' : 'cursor-pointer'}`}
            aria-label={`Show ${c.name} in the list`}
            title={c.name}
            tabIndex={copy || i !== stop ? -1 : 0}
            onClick={() => show(c)}
            // A click on the hidden copy mustn't leave focus inside it.
            onMouseDown={copy ? (e) => e.preventDefault() : undefined}
            onFocus={copy ? undefined : reveal}
            onBlur={copy ? undefined : () => setTwin(null)}
            data-twin-focused={copy && c.id === twin ? '' : undefined}
            onKeyDown={copy ? undefined : (e) => move(e, i)}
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
      ))}
    </ul>
  );

  const lap = { '--reel-lap': `${covers.length * SECONDS_PER_COVER}s` } as CSSProperties;
  const classes = [
    'hero-reel relative mt-3 flow-root [--cover-gap:8px] [--cover-r:11px] [--cover:48px] [--reel-fade:clamp(40px,12vw,200px)] max-sm:col-span-full sm:mt-0 sm:[--cover-gap:18px] sm:[--cover-r:20px] sm:[--cover:104px]',
    still ? 'hero-reel--still' : '-mx-gutter',
    paused && 'is-paused',
    idle && 'is-idle',
    held && 'is-held',
    dragging && 'is-dragging',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div ref={reelRef} className={classes} style={lap}>
      {/* First in the Tab order, ahead of the covers; set under the row's right end (over it on a phone).
          Not before there are covers to pause: a Tab from it would land past the row's covers, which
          arrive a moment after it (the games query), leaving them behind the keyboard. */}
      {!still && shown.length > 0 && (
        <button
          type="button"
          className="absolute top-1/2 right-gutter z-1 inline-flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[50%] border border-border bg-surface text-text2 opacity-100 shadow-(--shadow-md) [transition:opacity_0.15s,color_0.15s] hover:text-text hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue max-sm:before:absolute max-sm:before:-inset-2.5 max-sm:before:rounded-[50%] max-sm:before:content-[''] sm:top-[calc(100%+8px)] sm:size-6.5 sm:translate-y-0 sm:opacity-[0.85] sm:shadow-(--shadow-sm) xl:top-[calc(100%+16px)]"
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
            : `-mt-1.5 -mb-3.5 touch-pan-y touch-pinch-zoom overflow-clip mask-[linear-gradient(90deg,transparent,var(--color-black)_var(--reel-fade),var(--color-black)_calc(100%-var(--reel-fade)),transparent)] pt-1.5 pb-3.5 sm:-mt-3 sm:-mb-8 sm:pt-3 sm:pb-8 ${dragging ? 'cursor-grabbing' : 'cursor-grab'}`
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
          className={`hero-reel-track relative flex will-change-transform group-focus-within/view:[animation-play-state:paused] can-hover:has-[li:hover]:[animation-play-state:paused] ${still ? 'w-auto' : 'w-max animate-hero-reel'} ${paused || idle || held ? '[animation-play-state:paused]' : ''}`}
          key={want ? 'want' : 'own'}
        >
          {list(false)}
          {!still && list(true)}
        </div>
      </div>
    </div>
  );
}
