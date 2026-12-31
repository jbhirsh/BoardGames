import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { KW } from '../data/keywords';
import type { KeywordId } from '../data/types';
import { useItemFilter } from '../context/useFilter';
import { KeywordIcon } from './KeywordIcon';
import { present } from '../../shared/must.ts';

/** A tile's padding on both sides and the line at its left, which its longest word has to leave. */
const PAD = 5;

/** From this many tiles on a line, one may sit near the edge in small type. Approved for One Night Werewolf. */
const TIGHT = 6;
const TIGHT_OK =
  'body-size: Jess 2026-12-31 kept the six tiles on one line, as mocked; gutter: Jess 2026-12-31 kept the six tiles on one line, as mocked';

/** Each shape draws itself once (their pathLength is 1), one tile after another. */
const drawClass =
  'motion-safe:[&_:is(path,circle,rect)]:animate-[ink_0.75s_ease-out_calc(0.24s+var(--i)*0.13s)_backwards] motion-safe:[&_:is(path,circle,rect)]:[stroke-dasharray:1.02]';

/** The fewest even lines in which every word fits: the tiles on a line. All on one where nothing is laid out. */
function fitColumns(count: number, room: number, word: number): number {
  if (room <= 0) return count;
  for (let lines = 1; lines < count; lines++) {
    const columns = Math.ceil(count / lines);
    if (room / columns >= word + PAD) return columns;
  }
  return 1;
}

/** The widest single word in the tiles. A two-word name may take two lines, so only its longer word has to fit. */
function widestWord(list: HTMLElement): number {
  const widths = Array.from(list.querySelectorAll<HTMLElement>('[data-word]'), (word) => {
    word.style.width = 'min-content';
    const width = word.offsetWidth;
    word.style.width = '';
    return width;
  });
  return Math.max(0, ...widths);
}

/**
 * A header's keywords, printed like a box's: an icon over a word, in equal tiles with thin lines between. Every keyword
 * shows, none is a button, and a line that is short of a tile is centred.
 */
export default function KeywordTiles({
  keywords,
  expansion = false,
  draw = true,
}: {
  keywords: readonly KeywordId[];
  /** "Expansion" leads the tiles: a wish that needs its base game. */
  expansion?: boolean;
  /** The icons draw themselves as the tiles appear, unless motion is reduced. */
  draw?: boolean;
}) {
  const { lit } = useItemFilter();
  // The order the lists keep: the keywords the filter has lit, then the shortest name.
  const ordered = [...keywords].sort((a, b) => Number(lit.has(b)) - Number(lit.has(a)) || KW[a].length - KW[b].length);
  const tiles = [
    ...(expansion ? [{ id: 'expansion', icon: 'deck-building' as const, name: 'Expansion' }] : []),
    ...ordered.map((k) => ({ id: k, icon: k, name: KW[k] })),
  ];
  const count = tiles.length;
  const names = tiles.map((t) => t.id).join();
  const listRef = useRef<HTMLUListElement>(null);
  const [columns, setColumns] = useState(count);

  useLayoutEffect(() => {
    if (!count) return;
    const list = present(listRef.current);
    const fit = () => setColumns(fitColumns(count, list.clientWidth, widestWord(list)));
    fit();
    // The next frame, or the new height would loop the observer.
    let frame = 0;
    const ro = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    });
    ro.observe(list);
    // The web font can arrive after the first fit, with other widths.
    document.fonts.addEventListener('loadingdone', fit);
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      document.fonts.removeEventListener('loadingdone', fit);
    };
  }, [count, names]);

  if (!count) return null;
  const perLine = Math.min(columns, count) || count;
  return (
    <ul
      ref={listRef}
      aria-label="Keywords"
      className="flex cursor-default flex-wrap justify-center gap-y-3 text-center text-[12px] leading-4 text-text select-none sm:text-[14px]"
    >
      {tiles.map((tile, i) => (
        <li
          key={tile.id}
          className={`flex flex-col items-center justify-center gap-1 px-0.5 ${i % perLine ? 'border-l border-text/22' : ''}`}
          style={{ width: `${100 / perLine}%`, '--i': i } as CSSProperties}
        >
          <KeywordIcon keyword={tile.icon} className={`size-5 shrink-0 stroke-[1.7] ${draw ? drawClass : ''}`} />
          <span data-word="" data-lint-ok={perLine >= TIGHT ? TIGHT_OK : undefined}>
            {tile.name}
          </span>
        </li>
      ))}
    </ul>
  );
}
