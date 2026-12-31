import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { REDUCED_MOTION } from './useMediaQuery';
import { must, present } from '../../shared/must.ts';

const GAP = 12;
const GROW = { duration: 220, easing: 'cubic-bezier(0.3, 0.7, 0.2, 1)' };

/** Whether a name's words are too wide for a box of half the row. */
function overflows(cell: HTMLElement, row: number): boolean {
  const input = cell.querySelector('input');
  const words = cell.querySelector<HTMLElement>('[data-name-width]');
  if (!input || !words) return false;
  const look = getComputedStyle(input);
  const room = (row - GAP) / 2 - (parseFloat(look.paddingLeft) || 0) - (parseFloat(look.paddingRight) || 0) - 4;
  return words.offsetWidth > room;
}

/**
 * The name boxes of a two-a-row grid that take a whole row, their names being too long for half.
 * A box that moves or grows for it slides there.
 */
export function useLongNames(names: readonly string[]) {
  const [width, setWidth] = useState(() => window.innerWidth);
  useEffect(() => {
    const resized = () => setWidth(window.innerWidth);
    window.addEventListener('resize', resized);
    return () => window.removeEventListener('resize', resized);
  }, []);
  // What the layout turns on: each name, and one more or fewer box.
  const typed = JSON.stringify(names);
  const grid = useRef<HTMLDivElement>(null);
  const [long, setLong] = useState('');
  const was = useRef<{ long: string; boxes: DOMRect[] }>({ long: '', boxes: [] });

  useLayoutEffect(() => {
    const box = present(grid.current);
    const cells = [...box.children].filter((c): c is HTMLElement => c.matches('[data-seat], button'));
    const next = cells.flatMap((cell, i) => (overflows(cell, box.clientWidth) ? [i] : [])).join();
    if (next !== long) {
      setLong(next);
      return;
    }
    const boxes = cells.map((c) => c.getBoundingClientRect());
    if (was.current.long !== long && !window.matchMedia(REDUCED_MOTION).matches) {
      cells.forEach((cell, i) => {
        const from = was.current.boxes[i];
        const to = must(boxes[i]);
        if (!from || typeof cell.animate !== 'function') return;
        const x = from.left - to.left;
        const y = from.top - to.top;
        if (x === 0 && y === 0 && from.width === to.width) return;
        cell.animate(
          [
            { transform: `translate(${x}px, ${y}px)`, width: `${from.width}px` },
            { transform: 'none', width: `${to.width}px` },
          ],
          GROW,
        );
      });
    }
    was.current = { long, boxes };
  }, [typed, long, width]);

  return { grid, isLong: (i: number) => long.split(',').includes(String(i)) };
}
