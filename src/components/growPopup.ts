/**
 * A game's pop-up grows out of its cover, and goes back into its row or card (#862). `withCover`
 * makes the change in a transition, with `<html data-cover>` naming the way. CardPopup's
 * <ViewTransition> then calls `growPopup`, which moves the browser's pictures of the two.
 * `index.css` has the rest of the look.
 *
 * It marks <html>, not the transition's types: another transition still pending takes those first.
 */
import { startTransition, type ViewTransitionInstance } from 'react';
import { canGlide } from './glide';
import { rowSpot, turnedTo } from './openPopup';
import { WIDE_PX } from './widePx';

export const OPEN_MS = 380;
export const SHUT_MS = 340;
export const EASE = 'cubic-bezier(0.3, 0.7, 0.35, 1)';
/** The share of the way back in which the pop-up is cut to its row's size, and has faded. */
const CUT = 0.42;
/** A picture in a row narrower than this is an icon, not the cover. */
const COVER_MIN_PX = 30;

interface Sheet {
  panel: DOMRect;
  cover: DOMRect;
  /** The panel's top corners' radius. */
  radius: number;
}

/** The anchor whose pop-up this change opens. */
let opening: string | null = null;
/** The pop-ups on their way out, as they were measured while still in the page. */
const shutting = new Map<string, Sheet | undefined>();
/** The space between the page's bars, measured before the pop-up opens: an open one locks the page. */
let bars = { top: 0, bottom: Infinity };
/** Counts the changes, so only the latest one's end takes its mark off <html>. */
let changes = 0;
/** Which change began each move. Its pictures can start after a newer tap. */
const begun = new Map<string, number>();
const moveKey = (anchor: string, open: boolean) => `${open ? 'open' : 'shut'} ${anchor}`;

const openPanel = () => document.querySelector<HTMLElement>('[data-grow-panel]');

function measureSheet(panel: HTMLElement | null): Sheet | undefined {
  const cover = panel?.querySelector('[data-pop-cover]');
  if (!panel || !cover) return;
  return {
    panel: panel.getBoundingClientRect(),
    cover: cover.getBoundingClientRect(),
    radius: parseFloat(getComputedStyle(panel).borderTopLeftRadius) || 0,
  };
}

function readBars() {
  const at = (selector: string) =>
    [...document.querySelectorAll(selector)].map((el) => el.getBoundingClientRect()).find((r) => r.height > 0);
  return {
    top: at('[data-sticky-header]')?.bottom ?? 0,
    bottom: at('[data-phone-nav]')?.top ?? window.innerHeight,
  };
}

const liftName = (anchor: string) => `lift-${CSS.escape(anchor)}`;

/** Lifts a row or card out of the page as a layer of its own, or puts it back. */
export function liftRow(anchor: string, up: boolean): void {
  const row = document.getElementById(anchor);
  if (!row) return;
  if (up) {
    // Kept once given, as the glide's is: adding or dropping a layer as a move ends blanks the row.
    row.setAttribute('data-glide-layer', '');
    row.setAttribute('data-lifted', '');
    row.style.setProperty('view-transition-name', liftName(anchor));
    row.style.setProperty('view-transition-class', 'lift');
  } else {
    row.removeAttribute('data-lifted');
    row.style.removeProperty('view-transition-name');
    row.style.removeProperty('view-transition-class');
  }
}

/** Whether the pop-up being drawn grows out of `anchor`, and so has no rise of its own. */
export const isGrowing = (anchor: string) => opening === anchor;
/** Whether the pop-up leaving `anchor` goes back into it. */
export const isShutting = (anchor: string) => shutting.has(anchor);

/** Forgets a close that will be drawn with no transition, so nothing lifts its row or waits to end it. */
export function dropShut(anchor: string): void {
  shutting.delete(anchor);
  delete document.documentElement.dataset.cover;
}

/**
 * Opens or closes a pop-up as a `cover` transition. `anchor` names the row or card tapped.
 * An older browser, reduced motion and Back change it at once.
 */
export function withCover(change: () => void, anchor?: string): void {
  opening = null;
  changes += 1;
  delete document.documentElement.dataset.cover;
  delete document.documentElement.dataset.row;
  // React draws a change made on Back at once, so no transition would end and tidy up.
  // `window.event` is marked deprecated, but nothing else says a change is Back's.
  const { event } = window as { event?: Event };
  if (!canGlide() || event?.type === 'popstate') return change();
  const panel = openPanel();
  const up = panel?.dataset.growPanel;
  // A pop-up on its way out is still in the page. A tap on another row then opens that one.
  const closes = !!up && (!anchor || anchor === up) && !shutting.has(up);
  if (closes) {
    shutting.set(up, measureSheet(panel));
    begun.set(moveKey(up, false), changes);
  } else if (anchor) {
    bars = readBars();
    opening = anchor;
    begun.set(moveKey(anchor, true), changes);
    liftRow(anchor, true);
  }
  if (closes || anchor) document.documentElement.dataset.cover = closes ? 'shut' : 'open';
  // The hero's row turns as the pop-up moves, so it needs a live picture of its own (index.css).
  if (closes ? turnedTo() === up : anchor && rowSpot(anchor)) document.documentElement.dataset.row = '';
  startTransition(change);
}

const inset = (top: number, right: number, bottom: number, left: number, round: string) =>
  `inset(${top}px ${right}px ${bottom}px ${left}px round ${round})`;

/** With nowhere to grow from, the pop-up fades, and its row (when there is one) the other way. */
function fadeOnly(image: ViewTransitionInstance['new'], rowLayer: string | null, open: boolean, duration: number) {
  const fade = { duration, fill: 'both' } as const;
  const made = [image.animate({ opacity: open ? [0, 1] : [1, 0] }, fade)];
  if (rowLayer) {
    const frames = { opacity: open ? [1, 0] : [0, 1] };
    made.push(document.documentElement.animate(frames, { ...fade, pseudoElement: rowLayer }));
  }
  return made;
}

type Shape = { transform: string; clipPath: string };

/**
 * The pop-up's way back into its row. Only plain paper goes in under the row: its colors and edge fade
 * first. It's cut to the row's size early, so no blank patch hangs beside the row.
 */
function shutSheet(
  t: ViewTransitionInstance,
  image: ViewTransitionInstance['old'],
  small: Shape,
  full: Shape,
  time: number,
) {
  const move = { duration: time, easing: EASE, fill: 'both' } as const;
  const paper = getComputedStyle(document.documentElement).getPropertyValue('--color-surface').trim();
  return [
    t.group.animate([{ transform: full.transform }, { transform: small.transform }], move),
    t.group.animate([{ clipPath: full.clipPath }, { clipPath: small.clipPath }], { ...move, duration: time * CUT }),
    t.group.animate(
      { backgroundColor: [paper, paper, 'transparent', 'transparent'], offset: [0, 0.08, 0.36, 1] },
      { duration: time, fill: 'both' },
    ),
    image.animate({ opacity: [1, 0, 0], offset: [0.05, CUT, 1] }, { duration: time, fill: 'both' }),
  ];
}

/**
 * Moves the pop-up and its row as one, cover on cover, so each way ends with nothing to swap.
 * Returns what clears the move away.
 */
export function growPopup(t: ViewTransitionInstance, anchor: string, open: boolean): () => void {
  const made: Animation[] = [];
  const mine = begun.get(moveKey(anchor, open));
  const done = () => {
    if (mine === changes) {
      delete document.documentElement.dataset.cover;
      delete document.documentElement.dataset.row;
    }
    made.forEach((a) => a.cancel());
    // Not a row that a newer tap has just lifted to open again.
    if (mine === changes || opening !== anchor) liftRow(anchor, false);
    // An opening's end keeps what a close tapped during it has measured.
    if (!open) shutting.delete(anchor);
  };
  const root = document.documentElement;
  const row = document.getElementById(anchor);
  const sheet = open ? measureSheet(openPanel()) : shutting.get(anchor);
  const from = [...(row?.querySelectorAll('img') ?? [])]
    .map((img) => img.getBoundingClientRect())
    .find((r) => r.width > COVER_MIN_PX);
  const image = open ? t.new : t.old;
  const time = open ? OPEN_MS : SHUT_MS;
  const rowLayer = `::view-transition-${open ? 'old' : 'new'}(${liftName(anchor)})`;
  const box = row?.getBoundingClientRect();
  // With no row, no cover, or a row wholly behind a bar or off the screen, the pop-up only fades.
  if (!row || !box || !sheet || !from || box.bottom <= bars.top || box.top >= bars.bottom) {
    made.push(...fadeOnly(image, row ? rowLayer : null, open, time / 2));
    return done;
  }

  const { panel, cover, radius } = sheet;
  const wide = window.innerWidth >= WIDE_PX;
  const view = { width: window.innerWidth, height: window.innerHeight };
  // A row half under a bar is cut there, or it would be drawn over the bar as it lands.
  const under = { top: Math.max(0, bars.top - box.top), bottom: Math.max(0, box.bottom - bars.bottom) };
  const scale = from.width / cover.width;
  const x = from.left - scale * cover.left;
  const y = from.top - scale * cover.top;
  // The row's own corners, as the list or the card rounds them.
  const css = getComputedStyle(row);
  const corners = [
    css.borderTopLeftRadius,
    css.borderTopRightRadius,
    css.borderBottomRightRadius,
    css.borderBottomLeftRadius,
  ].map((r) => parseFloat(r) || 0);
  const rounded = (by: number) => corners.map((r) => `${r * by}px`).join(' ');
  const small = {
    transform: `translate(${x}px, ${y}px) scale(${scale})`,
    clipPath: inset(
      (box.top + under.top - y) / scale,
      view.width - (box.right - x) / scale,
      view.height - (box.bottom - under.bottom - y) / scale,
      (box.left - x) / scale,
      rounded(1 / scale),
    ),
  };
  // Room for a dialog's shadow as it grows.
  const spare = wide && open ? 60 : 0;
  const top = `${radius}px ${radius}px`;
  const full = {
    transform: 'translate(0px, 0px) scale(1)',
    clipPath: inset(
      panel.top - spare,
      view.width - panel.right - spare,
      view.height - panel.bottom - spare,
      panel.left - spare,
      wide ? `${top} ${top}` : `${top} 0px 0px`,
    ),
  };
  const move = { duration: time, easing: EASE, fill: 'both' } as const;
  const cut = { ...move, duration: time * CUT };
  if (open) made.push(image.animate([small, full], move));
  else made.push(...shutSheet(t, image, small, full, time));

  // The row, over the pop-up's head at the pop-up's full size, and in its own place.
  const grown = 1 / scale;
  const rowX = -x / scale + grown * box.left;
  const rowY = -y / scale + grown * box.top;
  const on = {
    transform: `translate(${rowX - box.left}px, ${rowY - box.top}px) scale(${grown})`,
    clipPath: inset(
      Math.max(0, (panel.top - rowY) / grown),
      Math.max(0, (rowX + grown * box.width - panel.right) / grown),
      0,
      Math.max(0, (panel.left - rowX) / grown),
      `${radius / grown}px ${radius / grown}px 0px 0px`,
    ),
  };
  const own = { transform: 'translate(0px, 0px) scale(1)', clipPath: inset(under.top, 0, under.bottom, 0, rounded(1)) };
  const onRow = (frames: Keyframe[] | PropertyIndexedKeyframes, options: KeyframeAnimationOptions) =>
    made.push(root.animate(frames, { ...options, pseudoElement: rowLayer }));
  if (open) {
    onRow([own, on], move);
  } else {
    onRow([{ transform: on.transform }, { transform: own.transform }], move);
    onRow([{ clipPath: on.clipPath }, { clipPath: own.clipPath }], cut);
  }
  onRow({ opacity: open ? [1, 0, 0] : [0, 1, 1], offset: [0, 0.3, 1] }, { duration: time, fill: 'both' });
  return done;
}
