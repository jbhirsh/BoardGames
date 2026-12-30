/**
 * The page's side of the sorting glide (#859): the games on screen and their covers.
 * Also the two moves CSS can't make. `GlidingResults` decides when; `index.css` has the look.
 */
import type { ViewTransitionInstance } from 'react';
import { flushSync } from 'react-dom';
import { REDUCED_MOTION } from '../hooks/useMediaQuery';

/** Only a browser that can tell one kind of transition from another, for someone who didn't ask for less motion. */
export function canGlide(): boolean {
  return (
    typeof document.startViewTransition === 'function' &&
    typeof CSS !== 'undefined' &&
    CSS.supports('selector(:active-view-transition-type(glide))') &&
    !window.matchMedia(REDUCED_MOTION).matches
  );
}

let atOnceNow = false;
/** Whether the change being drawn must not wait for a glide. */
export const isAtOnce = () => atOnceNow;

/** Draws a change now, with no glide, for a caller that looks for the new list straight after. */
export function atOnce(change: () => void): void {
  atOnceNow = true;
  try {
    flushSync(change);
  } finally {
    atOnceNow = false;
  }
}

/** The games' lines, rows and cards in `box`. */
const games = (box: HTMLElement) => [...box.querySelectorAll<HTMLElement>('[id^=game-]')];
const slugOf = (el: Element) => el.id.slice('game-'.length);
const between = (el: Element, top: number, bottom: number) => {
  const r = el.getBoundingClientRect();
  return r.height > 0 && r.bottom > top && r.top < bottom;
};

/** The slugs on the screen: below the bar at the top, above the one at the bottom. */
export function onScreenGames(box: HTMLElement): Set<string> {
  return new Set(
    games(box)
      .filter((el) => between(el, 100, window.innerHeight - 60))
      .map(slugOf),
  );
}

/**
 * Gives each game near the screen its own layer, and loads its cover at once.
 * The layer is kept: adding or dropping one blanks the game for a frame.
 */
export function readyNearScreen(box: HTMLElement): void {
  const near = window.innerHeight / 2;
  for (const el of games(box)) {
    if (!between(el, -near, window.innerHeight + near)) continue;
    el.setAttribute('data-glide-layer', '');
    for (const img of el.querySelectorAll('img')) {
      img.loading = 'eager';
      img.decoding = 'sync';
    }
  }
}

/** The longest a change waits for covers. */
const COVERS_WAIT_MS = 100;

/** Resolves once the pictures can be drawn, or after a tenth of a second. */
export function coversReady(sources: string[]): Promise<unknown> {
  const decoded = sources.map((src) => {
    const img = new Image();
    img.src = src;
    return typeof img.decode === 'function' ? img.decode().catch(() => undefined) : Promise.resolve(undefined);
  });
  return Promise.race([Promise.all(decoded), new Promise((done) => setTimeout(done, COVERS_WAIT_MS))]);
}

/** The animations on the browser's pictures of the page, which last as long as the pictures do. */
const pictures = () =>
  document
    .getAnimations()
    .filter((a) => (a.effect as KeyframeEffect | null)?.pseudoElement?.startsWith('::view-transition'));

/** Calls `then` once the browser has begun moving its pictures, or after a second without them. */
function whenTransitionShows(then: () => void): void {
  const started = performance.now();
  const look = () => {
    if (pictures().some((a) => a.playState === 'running') || performance.now() - started > 1000) then();
    else requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

/**
 * Calls `then` once the browser's pictures are gone, or after a second without them.
 * Not once they stop: a style change then starts them over.
 */
export function whenTransitionEnds(then: () => void): void {
  whenTransitionShows(function look() {
    if (pictures().length > 0) requestAnimationFrame(look);
    else then();
  });
}

/** From here up a computer's list shows only a few rows. */
const WIDE_PX = 769;
/** How far out an arriving game starts, and how long it takes. */
const SLIDE_PX = 160;
const SLIDE_MS = 420;
const TYPING_SLIDE = 0.55;

/**
 * A computer shows so few rows that hardly any stay on the screen through a sort. So a game that
 * arrives slides the last bit of its way in, from the side it comes from.
 */
export function slideIn(box: HTMLElement, was: string[], stayed: ReadonlySet<string>, typing: boolean): void {
  // With no game on the screen before, they fade in as layers of their own, which a slide would fight.
  if (window.innerWidth < WIDE_PX || stayed.size === 0) return;
  const first = was.findIndex((slug) => stayed.has(slug));
  for (const el of games(box)) {
    const slug = slugOf(el);
    if (stayed.has(slug) || !between(el, 100, window.innerHeight - 60)) continue;
    const at = was.indexOf(slug);
    const from = at >= 0 && at < first ? -SLIDE_PX : SLIDE_PX;
    const slide = el.animate(
      { transform: [`translateY(${from}px)`, 'none'], opacity: [0, 1, 1, 1, 1] },
      {
        duration: SLIDE_MS * (typing ? TYPING_SLIDE : 1),
        easing: 'cubic-bezier(0.35, 0.45, 0.3, 1)',
        fill: 'backwards',
      },
    );
    // Run before the browser shows the new page, it would be over before anyone saw it.
    slide.pause();
    whenTransitionShows(() => slide.play());
  }
}

/**
 * A game bound off the screen fades where it was. `cover`: the cover moves, between rows and cards.
 * Returns what clears it away, or it would hold the next move still.
 */
export function fadeWhereItWas(
  t: ViewTransitionInstance,
  id: string,
  typing: boolean,
  cover = false,
): (() => void) | undefined {
  const anim = t.group.getAnimations()[0];
  const el = document.getElementById(`game-${id}`);
  if (!el || !(anim?.effect instanceof KeyframeEffect)) return;
  const [from] = anim.effect.getKeyframes();
  const was = new DOMMatrix(String(from?.transform ?? 'none')).f;
  const to = ((cover && el.querySelector('img')) || el).getBoundingClientRect();
  const low = window.innerHeight - 70;
  const seen = to.top + to.height * 0.6 > 120 && to.top + to.height * 0.4 < low;
  if (seen) return;
  const [move, fade] = typing ? [200, 120] : [380, 220];
  anim.effect.setKeyframes([]);
  const held = `translate(${to.left}px, ${was}px)`;
  const made = [
    t.group.animate([{ transform: held }, { transform: held }], { duration: move, fill: 'both' }),
    t.new.animate({ opacity: [0, 0] }, { duration: move, fill: 'both' }),
    t.old.animate({ opacity: [1, 0] }, { duration: fade, easing: 'linear', fill: 'both' }),
  ];
  return () => made.forEach((a) => a.cancel());
}
