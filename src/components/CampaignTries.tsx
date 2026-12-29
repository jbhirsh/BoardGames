import CampaignMark from './CampaignMark';
import type { Attempt } from '../utils/hogwartsCampaign';
import { playDay } from '../utils/playLog';

/** One campaign game's attempts, latest first: how each ended, its day, who played, any box added and the rules. */
export default function CampaignTries({
  tries,
  today,
  empty,
}: {
  /** Oldest first, as they're numbered. */
  tries: readonly Attempt[];
  today: string;
  /** What to say of a game with none. */
  empty: string;
}) {
  if (!tries.length) return <p className="py-3 text-[14px] text-text2">{empty}</p>;
  return (
    <ul className="divide-y divide-border">
      {tries
        .map((attempt, i) => (
          <li key={attempt.id} className="flex gap-2.5 py-3">
            <CampaignMark won={attempt.won} className="h-6 w-5" />
            <div className="min-w-0 flex-1">
              <p className="flex justify-between gap-2 text-[14px] leading-5">
                <strong className={`font-semibold ${attempt.won ? 'text-gold-text' : 'text-text'}`}>
                  {attempt.won ? 'Won' : 'Lost'}, try {i + 1}
                </strong>
                <span className="flex-none text-[12px] text-text2">{playDay(attempt.playedOn, today)}</span>
              </p>
              <p className="text-[12px] wrap-break-word text-text2">{attempt.players.join(', ')}</p>
              <ul className="mt-1.5 flex flex-wrap gap-1" aria-label="What was used">
                {[
                  ...(attempt.box ? [`Monster Box ${attempt.box}`] : []),
                  ...(attempt.rules.length ? attempt.rules : ['No house rules']),
                ].map((rule) => (
                  <li
                    key={rule}
                    className="rounded-md border border-border px-2 py-0.5 text-[12px] leading-4 text-text2"
                  >
                    {rule}
                  </li>
                ))}
              </ul>
            </div>
          </li>
        ))
        .reverse()}
    </ul>
  );
}
