import { useEffect, useRef, useState } from 'react';
import CampaignCastle from './CampaignCastle';
import CampaignMarks from './CampaignMarks';
import CampaignTries from './CampaignTries';
import { GAMES, gameStanding, isWon, nextGame, triesAt, type Attempt, type Chapter } from '../utils/hogwartsCampaign';
import { present } from '../../shared/must.ts';

interface Props {
  attempts: readonly Attempt[];
  today: string;
  /** The campaign game whose attempts are open under it, by its id, or null. */
  selected: string | null;
  onSelect: (id: string | null) => void;
  /** The game just won for the first time, whose seal and window are stamped on. */
  stamped: string | null;
}

const cardClass = 'rounded-panel border border-border bg-surface shadow-(--shadow-sm)';

/** One game's row under the castle: its number, how it stands and a mark for each attempt. A tap opens its attempts. */
function GameRow({ game, attempts, today, selected, onSelect, stamped }: Props & { game: Chapter }) {
  const tries = triesAt(attempts, game);
  const shown = selected === game.id;
  let dotClass = 'border-field text-text2';
  if (isWon(attempts, game)) dotClass = 'border-seal-edge bg-seal text-seal-ink';
  else if (nextGame(attempts)?.id === game.id) dotClass = 'border-blue-fill bg-blue-fill text-on-fill';
  return (
    <li data-chapter={game.id}>
      <button
        type="button"
        className="flex min-h-15 w-full cursor-pointer items-center gap-3 px-3.5 py-2 text-left focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue"
        aria-expanded={shown}
        onClick={() => onSelect(shown ? null : game.id)}
      >
        <span
          // A 5 sits a touch lower than the other numbers, so it is nudged up.
          className={`flex size-8 flex-none items-center justify-center rounded-full border-[1.5px] text-[14px] font-bold tabular-nums ${game.n === 5 ? 'pb-px' : ''} ${dotClass} ${stamped === game.id ? 'animate-seal-stamp' : ''}`}
          aria-hidden="true"
        >
          {game.n}
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-[16px] leading-5 font-semibold text-dark">{game.name}</span>{' '}
          <span className="block text-[14px] leading-4.5 text-text2">{gameStanding(attempts, game)}</span>
        </span>
        <CampaignMarks tries={tries} />
      </button>
      {shown && (
        <div className="border-t border-border px-3.5">
          <CampaignTries tries={tries} today={today} empty="No tries yet." />
        </div>
      )}
    </li>
  );
}

/** The campaign as a castle at night, with a row for each game. One game is picked, by its window or its row. */
export default function CampaignMap(props: Props) {
  const { attempts, selected, stamped, onSelect } = props;
  const map = useRef<HTMLElement>(null);
  // The castle's frame, which sticks only where the castle stands beside the rows.
  const frame = useRef<HTMLDivElement>(null);
  // The last tap, whose other end is brought into view. A new object each tap, so a second tap does it again.
  const [tapped, setTapped] = useState<{ find: string } | null>(null);
  useEffect(() => {
    if (!tapped) return;
    const show = () => present(present(map.current).querySelector(tapped.find)).scrollIntoView({ block: 'nearest' });
    // Two frames: a row that opens makes the castle taller, and its drawing takes one to settle.
    let pending = requestAnimationFrame(() => (pending = requestAnimationFrame(show)));
    return () => cancelAnimationFrame(pending);
  }, [tapped]);
  const pickRow = (id: string | null) => {
    onSelect(id);
    // With the castle above the rows, a scroll to it would take the tapped row away.
    // A row closing drops the scroll still waiting: its ring is gone.
    const beside = id && getComputedStyle(present(frame.current)).position === 'sticky';
    setTapped(beside ? { find: '[data-ring]' } : null);
  };
  return (
    // In a wide card it takes the grid's tracks: the castle down the left, the rows beside it.
    <section
      ref={map}
      aria-label="Campaign map"
      className="mx-auto grid w-full max-w-115 grid-cols-1 gap-3 @min-[600px]:col-span-2 @min-[600px]:col-start-1 @min-[600px]:row-span-4 @min-[600px]:row-start-1 @min-[600px]:max-w-none @min-[600px]:grid-cols-subgrid @min-[600px]:grid-rows-subgrid @min-[600px]:self-stretch"
    >
      <div className="grid @min-[600px]:col-start-1 @min-[600px]:row-span-full">
        {/* No taller than the helper’s scroll box, it stays beside a long list, keeping the picked window on screen. */}
        <div ref={frame} className="grid @min-[600px]:sticky @min-[600px]:top-4 @min-[600px]:max-h-[calc(100cqh-32px)]">
          <CampaignCastle
            attempts={attempts}
            selected={selected}
            stamped={stamped}
            onPick={(id) => {
              onSelect(id);
              setTapped({ find: `[data-chapter="${id}"]` });
            }}
          />
        </div>
      </div>
      <ol
        className={`divide-y divide-border self-start overflow-hidden @min-[600px]:col-start-2 @min-[600px]:row-start-3 ${cardClass}`}
      >
        {GAMES.map((game) => (
          <GameRow key={game.id} game={game} {...props} onSelect={pickRow} />
        ))}
      </ol>
    </section>
  );
}
