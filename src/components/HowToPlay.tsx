import { HOWTO_SECTIONS, type HowtoLine } from '../data/gameCards';
import { citesIn, type Cite } from '../data/setupTypes';
import { howtoLayout, type HowtoBlock } from '../utils/howtoLayout';
import { CountChips } from './SetupCard';
import TutorialButton from './TutorialButton';
import ChipColumn from './ChipColumn';
import PageChip from './PageChip';
import Segmented from './Segmented';

/** Words with a `**number**` drawn blue, the numbers a count changes (in a line that is for some counts only). */
function Words({ text, counted }: { text: string; counted: boolean }) {
  if (!counted) return text;
  return text.split(/\*\*(.+?)\*\*/).map((part, i) =>
    i % 2 ? (
      <b key={i} className="font-semibold text-blue">
        {part}
      </b>
    ) : (
      part
    ),
  );
}

/** A line's list under its first sentence: numbered steps, a table of labels, bullets, a small table or paragraphs. */
function Block({ block, counted }: { block: HowtoBlock; counted: boolean }) {
  const words = (text: string) => <Words text={text} counted={counted} />;
  if (block.kind === 'steps')
    return (
      <ol className="mt-1 list-decimal pl-5">
        {block.items.map((item, i) => (
          <li key={i} className="py-0.5 pl-0.5">
            {words(item)}
          </li>
        ))}
      </ol>
    );
  if (block.kind === 'bullets')
    return (
      <ul className="mt-1 list-disc pl-5">
        {block.items.map((item, i) => (
          <li key={i} className="py-0.5">
            {words(item)}
          </li>
        ))}
      </ul>
    );
  if (block.kind === 'labels')
    return (
      <dl className="mt-1 grid grid-cols-[auto_minmax(0,1fr)]">
        {block.rows.map((row, i) => (
          <div key={i} className={`col-span-2 grid grid-cols-subgrid py-1.5 ${i > 0 ? 'border-t border-border' : ''}`}>
            <dt className="pr-3 font-semibold text-text">{words(row.label)}</dt>
            <dd>{words(row.text)}</dd>
          </div>
        ))}
      </dl>
    );
  if (block.kind === 'table')
    return (
      <div className="mt-1 overflow-x-auto">
        <table className="w-full border-collapse">
          <thead>
            <tr>
              {block.head.map((cell, i) => (
                <th key={i} scope="col" className="py-1 pr-2 text-left font-semibold text-text">
                  {words(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, i) => (
              <tr key={i} className="border-t border-border">
                {row.map((cell, j) => (
                  <td key={j} className="py-1 pr-2 align-top">
                    {words(cell)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  return block.items.map((item, i) => (
    <p key={i} className="mt-1">
      {words(item)}
    </p>
  ));
}

/** A line's words laid out: its first sentence, then any list it carries. */
function LineWords({ line }: { line: HowtoLine }) {
  const { lead, block } = howtoLayout(line.text);
  return (
    <>
      <Words text={lead} counted={line.counted} />
      {block && <Block block={block} counted={line.counted} />}
    </>
  );
}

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
 * The How to play card (#426), the Rule Helper panel's first tab: a heading for
 * each section (Goal, A turn, Don't forget, First game) and its lines, A turn
 * numbered, each with the rulebook page it comes from as a chip that opens the
 * reader there (a line the owner wrote has none). A turn's lines in a phase sit
 * under its heading, numbered again from 1 in each, and a line can lay out a list
 * (steps, a table) under its first sentence (`howtoLayout`). The players row is the Setup
 * card's own (`setup.choose` sets the same count) where some line is for some
 * counts only; New players / Experienced is its switch too.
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
                    const cites = citesIn(l);
                    return (
                      <li key={l.id} className="flex items-center pl-4">
                        <span className="flex min-w-0 flex-1 items-start gap-3 py-2">
                          {key === 'turn' && (
                            <span
                              aria-hidden="true"
                              className="-mt-0.5 grid size-6 shrink-0 place-items-center rounded-full bg-blue-bg text-[12px] font-semibold text-blue"
                            >
                              {i + 1}
                            </span>
                          )}
                          <div className="min-w-0 flex-1 text-[14px] leading-[1.4] text-text2">
                            <div className="max-w-[70ch]">
                              <LineWords line={l} />
                            </div>
                          </div>
                        </span>
                        {cites.length > 0 && (
                          <ChipColumn>
                            {cites.map((c, i, all) => (
                              <PageChip
                                key={`${i} ${c.page}`}
                                pdf={pdf}
                                label={label}
                                page={c.page}
                                stacked={all.length > 1}
                                readerFailed={readerFailed}
                                onOpen={() => onOpen(c)}
                              />
                            ))}
                          </ChipColumn>
                        )}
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
