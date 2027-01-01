import { useState } from 'react';
import { HOWTO_SECTIONS, type HowtoLine } from '../data/gameCards';
import type { Game } from '../data/types';
import { TimerRow } from './TimerWords';
import FoldRow from './FoldRow';
import HouseRules from './HouseRules';
import { citesIn } from '../data/setupTypes';
import type { PageCite } from '../utils/pageCites';
import { CountChips } from './SetupCard';
import TutorialButton from './TutorialButton';
import LineChips from './LineChips';
import LineText from './LineText';
import Segmented from './Segmented';
import { hasColumns } from '../utils/howtoLayout';
import { present } from '../../shared/must.ts';

/** A section's lines in runs of one phase each: a turn's lines under their phase's heading, numbered again in each. */
function runsOf(lines: readonly HowtoLine[]): { phase: string | null; lines: HowtoLine[] }[] {
  const runs: { phase: string | null; lines: HowtoLine[] }[] = [];
  for (const line of lines) {
    const last = runs.at(-1);
    // A Don't forget line's phase is its topic, which a plain list ignores.
    const phase = line.section === 'turn' ? (line.phase ?? null) : null;
    if (last && last.phase === phase) last.lines.push(line);
    else runs.push({ phase, lines: [line] });
  }
  return runs;
}

/** One section's lines, numbered when they are a turn's. */
function Lines({
  lines,
  numbered = false,
  ...chips
}: {
  lines: readonly HowtoLine[];
  numbered?: boolean;
  pdf: string;
  label: string;
  readerFailed: boolean;
  onOpen: (cite: PageCite) => void;
}) {
  return (
    <ul>
      {lines.map((l, i) => {
        const wide = hasColumns(l.text);
        return (
          <TimerRow
            key={l.id}
            inner={`flex items-center pl-4 ${wide ? 'flex-wrap' : ''}`}
            indent={numbered ? 'pl-13' : 'pl-4'}
          >
            <span className={`flex min-w-0 items-start gap-3 py-2 ${wide ? 'w-full pr-4' : 'flex-1'}`}>
              {numbered && (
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
            <LineChips cites={citesIn(l)} {...chips} row={wide} />
          </TimerRow>
        );
      })}
    </ul>
  );
}

/** Don't forget by topic, one open at a time. A topic the choices above leave empty isn't listed. */
function Topics({
  lines,
  ...chips
}: {
  lines: readonly HowtoLine[];
  pdf: string;
  label: string;
  readerFailed: boolean;
  onOpen: (cite: PageCite) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const topics = [...new Set(lines.map((l) => present(l.phase)))];
  return (
    <div className="mx-4 mt-1 mb-2 divide-y divide-border overflow-hidden rounded-control border border-border">
      {topics.map((topic) => {
        const mine = lines.filter((l) => l.phase === topic);
        return (
          <FoldRow
            key={topic}
            title={topic}
            count={mine.length}
            open={open === topic}
            onToggle={() => setOpen(open === topic ? null : topic)}
          >
            <div className="py-1">
              <Lines lines={mine} {...chips} />
            </div>
          </FoldRow>
        );
      })}
    </div>
  );
}

/**
 * How to play card (#426): house rules first, then sections. Lines have page chips, except the owner's. Turns are
 * numbered per phase. `LineText` draws a line's lists and tables. Players and experience switches are
 * the Setup card's.
 */
export default function HowToPlay({
  lines,
  house,
  topics = false,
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
  /** The game's house rules, at the top. With no lines they are the whole card, so they start open. */
  house?: Game['houseRules'];
  /** Don't forget shows as topics (hasTopics). */
  topics?: boolean;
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
  onOpen: (cite: PageCite) => void;
}) {
  const [houseOpen, setHouseOpen] = useState(lines.length === 0);
  const chips = { pdf, label, readerFailed, onOpen };
  return (
    <div aria-label="How to play" className="@container">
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
      {house && (
        <section aria-label="House rules" className={`px-4 pt-4 ${lines.length === 0 ? 'pb-4' : ''}`}>
          <div className="overflow-hidden rounded-control border border-border">
            <FoldRow
              large
              title="House rules"
              count={house.length}
              open={houseOpen}
              onToggle={() => setHouseOpen(!houseOpen)}
            >
              <HouseRules rules={house} />
            </FoldRow>
          </div>
        </section>
      )}
      {HOWTO_SECTIONS.map(({ key, title }) => {
        const mine = lines.filter((l) => l.section === key);
        if (mine.length === 0) return null;
        return (
          <section key={key} aria-label={title}>
            <h2 className="px-4 pt-4 pb-1 text-[16px] font-semibold text-text">{title}</h2>
            {topics && key === 'forget' ? (
              <Topics lines={mine} {...chips} />
            ) : (
              runsOf(mine).map((run, r) => (
                <div key={r}>
                  {run.phase !== null && (
                    <h3 className="px-4 pt-3 pb-0.5 text-[14px] font-semibold text-blue">{run.phase}</h3>
                  )}
                  <Lines lines={run.lines} numbered={key === 'turn'} {...chips} />
                </div>
              ))
            )}
          </section>
        );
      })}
    </div>
  );
}
