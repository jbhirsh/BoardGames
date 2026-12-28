import { countOf } from '../../utils/playLog';
import { coopResults, teamWords, type PlayedGame } from '../../utils/playStats';
import { BoxArt, Crew, panelTitleClass } from './statsParts';

/** The co-op games, which the table wins or loses as one, so they're kept off the podium. */
export default function WonTogether({ games, people }: { games: readonly PlayedGame[]; people: readonly string[] }) {
  const { games: team, wins, played } = coopResults(games);
  return (
    <section
      aria-label="Won together"
      className="rounded-panel border border-team-text-4/20 bg-coop-bg px-4 pt-4.5 pb-4 max-sm:-mt-1"
    >
      <div className="flex items-center gap-3.5">
        <div className="min-w-0 flex-1">
          <h2 className={panelTitleClass}>{wins ? `${countOf(wins, 'win')} together` : 'No team wins yet'}</h2>
          <p className="mt-1 text-[14px] text-text2">
            {played === 0 && 'A co-op win will show up here'}
            {wins < played && `Won ${wins} of ${played}. `}
            {played > 0 && "Co-op games count for all of us, so they're not on the podium"}
          </p>
        </div>
        <Crew people={people.slice(0, 4).map((_, i) => i)} />
      </div>
      {played > 0 && (
        <ul className="mt-3.5 grid grid-cols-3 gap-2.5">
          {team.slice(0, 3).map((g) => (
            <li key={g.key} className="min-w-0">
              <BoxArt src={g.game.img} className="aspect-square w-full rounded-control" />
              <p className="mt-1.75 text-[14px] leading-tight font-semibold wrap-break-word text-dark">{g.game.name}</p>
              <p className="text-[12px] text-text2">{teamWords(g.wins, g.played)}</p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
