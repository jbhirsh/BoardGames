import { useState, type CSSProperties, type ReactNode } from 'react';
import { PadGameContext, type PadGame } from '../context/playLogValue';
import type { Game } from '../data/types';
import { digitNudge } from '../utils/digitNudge';
import { useWakeLock } from '../hooks/useWakeLock';
import { InlinePadContext } from '../context/helperFrameValue';
import PageHeader from './PageHeader';

// Centers score digits for the current font: a hidden cap-high zero-width block on the baseline
// gives layout numbers.
function measureDigitNudge(): number {
  const line = document.createElement('div');
  line.style.cssText = 'position:absolute;visibility:hidden;font-size:16px;line-height:normal';
  const cap = document.createElement('span');
  cap.style.cssText = 'display:inline-block;width:0;height:1cap';
  line.append('0', cap);
  document.body.append(line);
  const box = line.getBoundingClientRect();
  const mark = cap.getBoundingClientRect();
  line.remove();
  return digitNudge({ height: box.height, baseline: mark.bottom - box.top, capHeight: mark.height });
}

interface Props {
  /** What the pad scores, under the heading: "7 Wonders", "Hearts". */
  name: string;
  /** Box art beside the heading: the game's or deck's; none without the games answer. */
  art?: Pick<Game, 'img' | 'name'>;
  /** The header in grey, while the games query, which brings the game, is out; the pad works meanwhile. */
  loading?: boolean;
  /** The heading, "Score Calculator" unless the page (the table timer) says otherwise. */
  title?: string;
  /** The page's whole column, not 720px: for a page with no rows of labels and boxes (who goes first). */
  wide?: boolean;
  /** The game scored, for the play log (#627); only score pages set it, so others log nothing. */
  padGame?: PadGame;
  /** Inside the Rule Helper (#912): the pad alone, without the page's header and Scoring Rules. */
  inline?: boolean;
  children: ReactNode;
}

/**
 * Every score pad's frame (inside PageFrame): title, header, centered digits (--digit-nudge), 720px
 * max so labels stay near boxes. Holds a wake lock (useWakeLock) so phones don't lock between
 * turns.
 */
export default function ScorePadFrame({
  name,
  art,
  loading = false,
  title = 'Score Calculator',
  wide = false,
  padGame,
  inline = false,
  children,
}: Props) {
  const [nudge] = useState(measureDigitNudge);
  // Inside the helper, the calculator's card holds it, only while unfolded.
  useWakeLock(!inline);
  if (inline) {
    return (
      <InlinePadContext value={true}>
        {/* A score sheet's sticky cells take the page's background, which here is the card's. */}
        <div style={{ '--digit-nudge': `${nudge}px`, '--color-bg': 'var(--color-surface)' } as CSSProperties}>
          <PadGameContext.Provider value={padGame ?? null}>{children}</PadGameContext.Provider>
        </div>
      </InlinePadContext>
    );
  }
  return (
    <>
      <title>{`${name} ${title === 'Score Calculator' ? 'score' : title.toLowerCase()} · The Game Room`}</title>
      <PageHeader title={title} desc={name} art={art ?? true} loading={loading} />
      {/* 720px at most: across the page's whole 960px a row's label sat
          some 870px from its box. A phone's pads are narrower anyway. */}
      <div
        className={
          wide
            ? undefined
            : 'mx-auto w-full max-w-180 max-sm:has-data-win:flex max-sm:has-data-win:flex-1 max-sm:has-data-win:flex-col'
        }
        style={{ '--digit-nudge': `${nudge}px` } as CSSProperties}
      >
        <PadGameContext.Provider value={padGame ?? null}>{children}</PadGameContext.Provider>
      </div>
    </>
  );
}
