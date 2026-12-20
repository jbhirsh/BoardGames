import { useState, type CSSProperties, type ReactNode } from 'react';
import { PadGameContext, type PadGame } from '../context/playLogValue';
import type { Game } from '../data/types';
import { digitNudge } from '../utils/digitNudge';
import { useWakeLock } from '../hooks/useWakeLock';
import PageHeader from './PageHeader';

// The score boxes' digits, moved to the middle of the box for the font in
// use. A hidden line in the boxes' font (16px) gives the layout's own
// numbers: a zero-width block one cap high sits on the baseline.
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
  /** The box art beside the heading: the game's, or for a deck's game the deck's; none without the games query's answer. */
  art?: Pick<Game, 'img' | 'name'>;
  /** The header in grey, while the games query, which brings the game, is out; the pad works meanwhile. */
  loading?: boolean;
  /** The heading, "Score Calculator" unless the page (the table timer) says otherwise. */
  title?: string;
  /** The page's whole column, not 720px: for a page with no rows of labels and boxes (who goes first). */
  wide?: boolean;
  /** The game the pad scores, for the owner's play log (#627): the score page's; none on another page, so nothing is logged. */
  padGame?: PadGame;
  children: ReactNode;
}

/**
 * What every score pad sits in (inside PageFrame): the page's title, the
 * header (the box art, "Score Calculator" and the game's name), and the boxes' digits set
 * in the middle (--digit-nudge), the pad itself 720px at most so its rows'
 * labels stay near their boxes. While the page is open it holds a screen
 * wake lock (useWakeLock), so a phone on the table doesn't lock between
 * turns.
 */
export default function ScorePadFrame({
  name,
  art,
  loading = false,
  title = 'Score Calculator',
  wide = false,
  padGame,
  children,
}: Props) {
  const [nudge] = useState(measureDigitNudge);
  useWakeLock(true);
  return (
    <>
      <title>{`${name} ${title === 'Score Calculator' ? 'score' : title.toLowerCase()} · The Game Room`}</title>
      <PageHeader title={title} desc={name} art={art ?? true} loading={loading} />
      {/* 720px at most: across the page's whole 960px a row's label sat
          some 870px from its box. A phone's pads are narrower anyway. */}
      <div
        className={wide ? undefined : 'mx-auto max-w-180'}
        style={{ '--digit-nudge': `${nudge}px` } as CSSProperties}
      >
        <PadGameContext.Provider value={padGame ?? null}>{children}</PadGameContext.Provider>
      </div>
    </>
  );
}
