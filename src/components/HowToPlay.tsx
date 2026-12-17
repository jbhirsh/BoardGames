import { HOWTO_SECTIONS, type HowtoLine } from '../data/gameCards';
import { citesIn, type Cite } from '../data/setupTypes';
import { CountChips } from './SetupCard';
import PageChip from './PageChip';
import Segmented from './Segmented';

/** A line's text with a `**number**` drawn blue, the numbers a count changes. */
function Words({ line }: { line: HowtoLine }) {
  if (!line.counted) return line.text;
  return line.text.split(/\*\*(.+?)\*\*/).map((part, i) =>
    i % 2 ? (
      <b key={i} className="font-semibold text-blue">
        {part}
      </b>
    ) : (
      part
    ),
  );
}

/**
 * The How to play card (#426), the Rule Helper panel's first tab: a heading for
 * each section (Goal, A turn, Don't forget, First game) and its lines, A turn
 * numbered, each with the rulebook page it comes from as a chip that opens the
 * reader there (a line the owner wrote has none). The players row is the Setup
 * card's own (`setup.choose` sets the same count) where some line is for some
 * counts only; New players / Experienced is its switch too.
 */
export default function HowToPlay({
  lines,
  counts,
  players,
  onPlayers,
  levels,
  pdf,
  label,
  readerFailed,
  onOpen,
}: {
  lines: readonly HowtoLine[];
  /** The counts to pick from, or null when no line is for some counts only. */
  counts: readonly number[] | null;
  players: number | null;
  onPlayers: (n: number) => void;
  /** The New players / Experienced choice, where the setup card has one. */
  levels?: { experienced: boolean; onChange: (experienced: boolean) => void };
  pdf: string;
  /** The rulebook's name, for each chip's label. */
  label: string;
  readerFailed: boolean;
  onOpen: (cite: Cite) => void;
}) {
  return (
    <div aria-label="How to play">
      {counts && (
        <div className="px-4 pt-3 pb-1">
          {players === null && <p className="mb-2 text-[14px] text-text2">How many are playing?</p>}
          <CountChips counts={counts} players={players} onChoose={onPlayers} />
        </div>
      )}
      {levels && (
        <div className="mx-4 mt-3 mb-1">
          <Segmented
            fill
            label="How to play for"
            value={levels.experienced ? 'experienced' : 'new'}
            onChange={(v) => levels.onChange(v === 'experienced')}
            items={[
              { key: 'new', label: 'New players' },
              { key: 'experienced', label: 'Experienced' },
            ]}
          />
        </div>
      )}
      {HOWTO_SECTIONS.map(({ key, title }) => {
        const mine = lines.filter((l) => l.section === key);
        if (mine.length === 0) return null;
        return (
          <section key={key} aria-label={title}>
            <h3 className="px-4 pt-4 pb-1 text-[16px] font-semibold text-text">{title}</h3>
            <ul>
              {mine.map((l, i) => {
                const cites = citesIn(l);
                return (
                  <li key={l.id} className="flex items-start pl-4">
                    <span className="flex min-w-0 flex-1 items-start gap-3 py-2">
                      {key === 'turn' && (
                        <span
                          aria-hidden="true"
                          className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-blue-bg text-[12px] font-semibold text-blue"
                        >
                          {i + 1}
                        </span>
                      )}
                      <span className="min-w-0 flex-1 text-[14px] leading-[1.4] text-text2">
                        <Words line={l} />
                      </span>
                    </span>
                    {cites.length > 0 && (
                      <div className="flex shrink-0 flex-col">
                        {cites.map((c, i, all) => (
                          <PageChip
                            key={`${i} ${c.page}`}
                            pdf={pdf}
                            label={label}
                            page={c.page}
                            top
                            stacked={all.length > 1}
                            readerFailed={readerFailed}
                            onOpen={() => onOpen(c)}
                          />
                        ))}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
