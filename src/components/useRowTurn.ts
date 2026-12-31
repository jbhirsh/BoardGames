/**
 * Turns the hero's row to the open game and back (#888).
 * - It winds the row's own animation, as a drag does.
 * - A transform on each `li` sizes its cover. The button keeps its own for hover.
 */
import { useEffect, useEffectEvent, type RefObject } from 'react';
import { coverPose, shortWay } from '../utils/rowSizes';
import { onTurn, turnedTo } from './openPopup';
import { WIDE_PX } from './widePx';
import { present } from '../../shared/must.ts';

const WIND_MS = 480;
const PER_COVER_MS = 45;
const MOST_MS = 900;
const START_MS = 60;
const GROW_MS = 520;
const BACK_MS = 320;
/** The row gets back to its speed over this. */
const ROLL_MS = 900;

const easeWind = (t: number) => 1 - (1 - t) ** 4;
const easeGrow = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;
const easeBack = (t: number) => 1 - (1 - t) ** 2;

/** Calls `draw` each frame with the eased share done, after `delay`, then `then`. */
function tween(delay: number, ms: number, ease: (t: number) => number, draw: (v: number) => void, then?: () => void) {
  let frame = 0;
  const from = performance.now() + delay;
  // The clock is read here: the frame's own timestamp can stand still in WebKit, stopping a turn
  // part-way.
  const step = () => {
    const t = Math.min(1, Math.max(0, (performance.now() - from) / ms));
    draw(ease(t));
    if (t < 1) frame = requestAnimationFrame(step);
    else then?.();
  };
  frame = requestAnimationFrame(step);
  return () => cancelAnimationFrame(frame);
}

export function useRowTurn(
  reelRef: RefObject<HTMLDivElement | null>,
  trackRef: RefObject<HTMLDivElement | null>,
  // Less motion asked for: a still row, which never turns.
  still: boolean,
  onStart: () => void,
) {
  const started = useEffectEvent(onStart);

  useEffect(() => {
    if (still) return;
    const reel = present(reelRef.current);
    let stops: (() => void)[] = [];
    /** How far from the resting row (0) to the turned one (1). */
    let share = 0;
    let anchor: string | null = null;
    // The way the row was gliding (-1 after a leftward pull), for it to roll on afterward.
    let way = 1;

    const halt = () => {
      stops.forEach((stop) => stop());
      stops = [];
    };

    // The row as it is now. jsdom has no animations, and a still row none to wind.
    const read = () => {
      const track = present(trackRef.current);
      const anim = (track as Partial<Element>).getAnimations?.()[0];
      const items = [...track.querySelectorAll('li')];
      const first = items[0];
      if (!anim || !first) return null;
      const count = items.length / 2;
      // One copy's width, from where the second starts. `scrollWidth` would grow with the grown covers.
      const half = present(items[count]).offsetLeft - first.offsetLeft;
      const lap = Number(present(anim.effect).getComputedTiming().duration);
      const width = first.offsetWidth;
      const step = half / count;
      // The place, in covers from the first, that is in the middle of the window.
      const middle = (present(reel.querySelector('.hero-reel-view')).getBoundingClientRect().width - width) / 2;
      // A lap carries the track from one copy's width left of its place back to it (`hero-reel`).
      const at = () => (middle - (Number(anim.currentTime) / lap - 1) * half) / step;
      const wind = (place: number) => {
        const time = (1 + (middle - place * step) / half) * lap;
        anim.currentTime = ((time % lap) + lap) % lap;
      };
      return { anim, items, count, width, gap: step - width, at, wind };
    };

    const draw = () => {
      const row = read();
      if (!row) return;
      const { items, count, width, gap, at } = row;
      const place = at();
      const wide = window.innerWidth >= WIDE_PX;
      items.forEach((item, i) => {
        // Both copies are one loop, so each cover takes its place nearest the middle.
        const pose = coverPose(shortWay(i - place, count * 2), share, width, gap, wide);
        const x = pose.x - (i - place) * (width + gap);
        item.style.transform = `translate(${x}px, ${pose.y}px) scale(${pose.scale})`;
        item.style.zIndex = String(pose.z);
        item.style.setProperty('--dark', String(pose.dark));
      });
    };

    const clear = () => {
      delete reel.dataset.turned;
      // Gone already when the row itself is leaving.
      trackRef.current?.querySelectorAll('li').forEach((item) => item.removeAttribute('style'));
    };

    const turn = (to: string) => {
      const row = read();
      const index = row?.items.findIndex((item) => item.dataset.anchor === to) ?? -1;
      if (!row || index < 0) return;
      halt();
      started();
      reel.dataset.turned = '';
      // Only a row at its own speed says its way: an interrupted roll-on has a part of one.
      if (Math.abs(row.anim.playbackRate) === 1) way = row.anim.playbackRate;
      const from = row.at();
      const turns = shortWay(index - from, row.count);
      const ms = Math.min(MOST_MS, WIND_MS + Math.abs(turns) * PER_COVER_MS);
      const start = share;
      draw();
      stops = [
        tween(START_MS, ms, easeWind, (v) => {
          row.wind(from + turns * v);
          draw();
        }),
        tween(START_MS + ms / 2, GROW_MS, easeGrow, (v) => {
          share = start + (1 - start) * v;
          draw();
        }),
      ];
    };

    const back = () => {
      halt();
      const start = share;
      const row = read();
      if (!row || !('turned' in reel.dataset)) return;
      stops = [
        tween(
          0,
          BACK_MS,
          easeBack,
          (v) => {
            share = start * (1 - v);
            draw();
          },
          () => {
            clear();
            const { anim } = row;
            anim.playbackRate = 0;
            let set = 0;
            stops = [
              tween(
                0,
                ROLL_MS,
                (t) => t,
                (v) => {
                  // A pull during the roll-on set its own speed: it keeps it.
                  if (anim.playbackRate !== set) return halt();
                  set = v * way;
                  anim.playbackRate = set;
                },
              ),
            ];
          },
        ),
      ];
    };

    const change = () => {
      anchor = turnedTo();
      if (anchor) turn(anchor);
      else back();
    };
    // A new width: the same cover, in the new middle.
    const resize = () => {
      const row = anchor ? read() : null;
      if (!row) return;
      const index = row.items.findIndex((item) => item.dataset.anchor === anchor);
      if (index < 0) return;
      halt();
      share = 1;
      row.wind(index);
      draw();
    };

    const unsubscribe = onTurn(change);
    window.addEventListener('resize', resize);
    return () => {
      unsubscribe();
      window.removeEventListener('resize', resize);
      halt();
      clear();
    };
  }, [reelRef, trackRef, still]);
}
