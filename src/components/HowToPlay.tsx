import { HOWTO_SECTIONS, type HowtoLine } from '../data/gameCards';
import { citesIn, type Cite } from '../data/setupTypes';
import { CountChips } from './SetupCard';
import TutorialButton from './TutorialButton';
import LineChips from './LineChips';
import LineText from './LineText';
import Segmented from './Segmented';
import { hasColumns } from '../utils/howtoLayout';

/** A section's lines in runs of one phase each: a turn's lines under their phase's heading, numbered again in each. */
function runsOf(lines: readonly HowtoLine[]): { phase: string | null; lines: HowtoLine[] }[] {
  const runs: { phase: string | null; lines: HowtoLine[] }[] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    const phase = line.phase ?? null;
    if (last && last.phase === phase) last.lines.push(line);
    else runs.push({ phase, lines: [line] });
  }
  return runs;
}

/**
 * How to play card (#426): sections with page chips (none for owner lines), turns
 * numbered per phase. `LineText` draws a line's lists and tables. Players and experience switches are
 * the Setup card's.
 */
export default function HowToPlay({
  lines,
  counts,
  players,
  onPlayers,
  levels,
  tutorial,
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
  /** The game's tutorial video, if it has one: a link under the choices. */
  tutorial?: string;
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
      {tutorial && (
        <div className="mx-4 mt-3 mb-1 [&_a]:w-full [&_a]:justify-center">
          <TutorialButton href={tutorial} />
        </div>
      )}
      {HOWTO_SECTIONS.map(({ key, title }) => {
        const mine = lines.filter((l) => l.section === key);
        if (mine.length === 0) return null;
        return (
          <section key={key} aria-label={title}>
            <h2 className="px-4 pt-4 pb-1 text-[16px] font-semibold text-text">{title}</h2>
            {runsOf(mine).map((run, r) => (
              <div key={r}>
                {run.phase !== null && (
                  <h3 className="px-4 pt-3 pb-0.5 text-[14px] font-semibold text-blue">{run.phase}</h3>
                )}
                <ul>
                  {run.lines.map((l, i) => {
                    const wide = hasColumns(l.text);
                    return (
                      <li key={l.id} className={`flex items-center pl-4 ${wide ? 'flex-wrap' : ''}`}>
                        <span className={`flex min-w-0 items-start gap-3 py-2 ${wide ? 'w-full pr-4' : 'flex-1'}`}>
                          {key === 'turn' && (
                            <span
                              aria-hidden="true"
                              className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-blue-bg text-[12px] font-semibold text-blue"
                            >
                              {i + 1}
                            </span>
                          )}
                          <div className="min-w-0 flex-1 text-[14px] leading-[1.4] text-text2">
                            <LineText text={l.text} />
                          </div>
                        </span>
                        <LineChips
                          cites={citesIn(l)}
                          pdf={pdf}
                          label={label}
                          readerFailed={readerFailed}
                          onOpen={onOpen}
                          row={wide}
                        />
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </section>
        );
      })}
    </div>
  );
}
