// The scoreboard pad's standings (ScoreboardPad.tsx): the totals, and the winner once it is over.
import { showScore } from '../utils/scoreInput';
import ScoreCards from './ScoreCards';
import TokenHearts from './TokenHearts';
import WinBanner from './WinBanner';
import { panelClass, winGrowClass } from './scorePadClasses';
import { must, present } from '../../shared/must.ts';

export default function BoardStandings({
  shown,
  totals,
  winners,
  leaders,
  tokens,
  target,
  over,
  finished,
  celebrate,
  status,
  onTokens,
}: {
  shown: string[];
  totals: number[];
  /** Who has won, by seat: the hearts' winners, or the leaders. */
  winners: number[];
  leaders: number[];
  /** Whether scores are kept as heart tokens toward `target`. */
  tokens: boolean;
  target: number | null;
  over: boolean;
  finished: boolean;
  celebrate: boolean;
  status: string;
  onTokens: (player: number, n: number) => void;
}) {
  const names = winners.map((i) => shown[i]);
  return (
    <section aria-label="Standings" className={finished ? winGrowClass : undefined}>
      {tokens ? (
        <div className={`${panelClass} mb-3`}>
          <TokenHearts names={shown} tokens={totals} target={present(target)} onSet={onTokens} />
        </div>
      ) : (
        <ScoreCards
          label="Standings"
          cards={shown.map((name, i) => ({
            name,
            score: showScore(must(totals[i])),
            leads: over && winners.includes(i),
          }))}
        />
      )}
      {finished ? (
        <div className={`mb-3 max-sm:mt-9 max-sm:mb-6 ${winGrowClass}`} data-win>
          <WinBanner
            celebrate={celebrate}
            headline={`${names.join(' and ')} ${names.length > 1 ? 'tie for the win' : 'wins'}.`}
            detail={tokens ? `${totals[must(winners[0])]} tokens` : `${showScore(must(totals[must(leaders[0])]))} pts`}
            result={shown.map((name, i) => ({ name, score: must(totals[i]), won: winners.includes(i) }))}
          />
        </div>
      ) : (
        status && (
          <p className="mb-3 text-[16px] text-text" role="status">
            {status}
          </p>
        )
      )}
    </section>
  );
}
