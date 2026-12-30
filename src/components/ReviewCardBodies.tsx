// What the review sheet (ReviewCardsSheet.tsx) previews of each part, as the app would show it.
import { useMemo, useState } from 'react';
import {
  HOWTO_SECTIONS,
  plainRule,
  type CalculatorJson,
  type HowtoJson,
  type ScoringJson,
  type SetupCardJson,
} from '../data/gameCards';
import { outcomeNote } from '../utils/cardEdit';
import { setupToText } from '../data/lineMarks';
import { calculatorInputs } from '../utils/cardsRow';
import CalculatorNote from './CalculatorNote';
import CalculatorPreview from './CalculatorPreview';
import { Chip, MoreEvidence, noteClass, Quote } from './CardEvidence';
import { SetupFactsView } from './SetupFacts';
import LineText from './LineText';
import LongNotes from './LongNotes';
import Segmented from './Segmented';

/** A line of a part, on the 4px scale: 12px above and below its 20px line (and its 16px note). */
const lineClass =
  'flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-border px-4 py-3 text-[14px] leading-5 text-text';
/** The setup card's row of player counts in the app (Segmented, one chip each). */
function CountPicker({
  counts,
  value,
  onChange,
}: {
  counts: readonly number[];
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <Segmented
      fill
      label="Players"
      value={String(value)}
      onChange={(k) => onChange(Number(k))}
      items={counts.map((n) => ({ key: String(n), label: n }))}
    />
  );
}

/** The setup card's New players / Experienced switch in the app. */
function LevelPicker({ experienced, onChange }: { experienced: boolean; onChange: (experienced: boolean) => void }) {
  return (
    <Segmented
      fill
      label="Setup for"
      value={experienced ? 'experienced' : 'new'}
      onChange={(v) => onChange(v === 'experienced')}
      items={[
        { key: 'new', label: 'New players' },
        { key: 'experienced', label: 'Experienced' },
      ]}
    />
  );
}

/** A setup line's words with every number and pick as plain text, to compare with its quote. */
const plainText = (l: { text: readonly (string | { n: string } | { pick: string })[] }) =>
  l.text.map((t) => (typeof t === 'string' ? t : 'n' in t ? t.n : t.pick)).join('');

/** What is over a writing limit in a line of the part, by the line's id. */
export type NotesOf = (line: string) => readonly string[];

/** The first line with something over a limit, which the part opens on: the pickers may hide it otherwise. */
const firstLong = <L extends { id: string }>(lines: readonly L[], notesOf: NotesOf) =>
  lines.find((l) => notesOf(l.id).length > 0);
/** The player count a part opens on: the lowest, or the lowest `line` is for. */
const openingCount = (counts: readonly number[], line: { counts: readonly number[] | null } | undefined) =>
  counts.find((n) => line?.counts?.includes(n)) ?? counts[0] ?? 0;

export function SetupBody({ card, notesOf }: { card: SetupCardJson; notesOf: NotesOf }) {
  // The app setup card's picker: player count, and New players or Experienced where lines differ.
  const counts = [...card.counts].sort((x, y) => x - y);
  // Lines for some counts only are what the picker changes; with none, it would change nothing.
  const byCount = card.lines.some((l) => l.counts !== null) && counts.length > 1;
  const long = firstLong(card.lines, notesOf);
  const [players, setPlayers] = useState(openingCount(counts, long));
  const [experienced, setExperienced] = useState(long?.level === 'experienced');
  const shown = card.lines.filter(
    (l) =>
      (l.counts === null || l.counts.includes(players)) &&
      (l.level === null || (l.level === 'experienced') === experienced),
  );
  return (
    <>
      {(byCount || card.levels) && (
        <div className="flex flex-col gap-2 px-4 py-3">
          {byCount && <CountPicker counts={counts} value={players} onChange={setPlayers} />}
          {card.levels && <LevelPicker experienced={experienced} onChange={setExperienced} />}
        </div>
      )}
      <ul>
        {shown.map((l) => (
          <li key={l.id} className={lineClass}>
            <div className="min-w-0 flex-1">
              {/* Blue marks what the player picker changes: a number in a line for some counts only. */}
              <LineText text={l.counts === null ? plainRule(plainText(l)) : setupToText(l.text)} />
              <LongNotes notes={notesOf(l.id)} />
              {l.sources[0] && <Quote quote={l.sources[0].quote} line={plainText(l)} />}
            </div>
            {l.sources[0] && <Chip page={l.sources[0].page} endPage={l.sources[0].endPage} />}
            <MoreEvidence sources={l.sources} line={plainText(l)} />
          </li>
        ))}
      </ul>
      <SetupFactsView card={card} notesOf={notesOf} />
    </>
  );
}

/**
 * Scoring Rules, with a count picker when some rule is count-specific (counts from rules and setup
 * card). Blue numbers mark only those rules.
 */
export function ScoringBody({
  card,
  setupCounts,
  notesOf,
}: {
  card: ScoringJson;
  setupCounts: readonly number[];
  notesOf: NotesOf;
}) {
  const counts = useMemo(
    () => [...new Set([...setupCounts, ...card.rules.flatMap((r) => r.counts ?? [])])].sort((x, y) => x - y),
    [setupCounts, card.rules],
  );
  const byCount = card.rules.some((r) => r.counts !== null);
  const [players, setPlayers] = useState(openingCount(counts, firstLong(card.rules, notesOf)));
  const shown = card.rules.filter((r) => r.counts === null || r.counts.includes(players));
  return (
    <>
      {byCount && (
        <div className="px-4 py-3">
          <CountPicker counts={counts} value={players} onChange={setPlayers} />
        </div>
      )}
      <ul>
        {shown.map((r) => (
          <li key={r.id} className={lineClass}>
            <div className="min-w-0 flex-1">
              <LineText text={plainRule(r.text, r.counts)} />
              {outcomeNote(r) && <span className={noteClass}>{outcomeNote(r)}</span>}
              <LongNotes notes={notesOf(r.id)} />
              {r.sources[0] && <Quote quote={r.sources[0].quote} line={r.text} />}
            </div>
            {r.sources[0] && <Chip page={r.sources[0].page} endPage={r.sources[0].endPage} />}
            <MoreEvidence sources={r.sources} line={r.text} />
          </li>
        ))}
      </ul>
    </>
  );
}

/**
 * How to play lines by section, with a count picker when some line is count-specific (blue numbers
 * only there).
 */
export function HowtoBody({
  card,
  setupCounts,
  notesOf,
}: {
  card: HowtoJson;
  setupCounts: readonly number[];
  notesOf: NotesOf;
}) {
  const counts = [...new Set([...setupCounts, ...card.lines.flatMap((l) => l.counts ?? [])])].sort((x, y) => x - y);
  const byCount = card.lines.some((l) => l.counts !== null);
  const [players, setPlayers] = useState(openingCount(counts, firstLong(card.lines, notesOf)));
  const shown = card.lines.filter((l) => l.counts === null || l.counts.includes(players));
  return (
    <>
      {/* The level between the sheet's title and the sections', for a screen reader. */}
      <h3 className="sr-only">Preview</h3>
      {byCount && (
        <div className="px-4 py-3">
          <CountPicker counts={counts} value={players} onChange={setPlayers} />
        </div>
      )}
      {HOWTO_SECTIONS.map(({ key, title }) => {
        const lines = shown.filter((l) => l.section === key);
        return (
          lines.length > 0 && (
            <section key={key}>
              <h4 className="border-t border-border px-4 pt-3 text-[14px] font-semibold text-text">{title}</h4>
              <ul>
                {lines.map((l) => (
                  <li
                    key={l.id}
                    className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2 text-[14px] leading-5 text-text"
                  >
                    <div className="min-w-0 flex-1">
                      <LineText text={plainRule(l.text, l.counts)} />
                      <LongNotes notes={notesOf(l.id)} />
                      {l.sources[0] && <Quote quote={l.sources[0].quote} line={l.text} />}
                    </div>
                    {l.sources[0] && <Chip page={l.sources[0].page} endPage={l.sources[0].endPage} />}
                    <MoreEvidence sources={l.sources} line={l.text} />
                  </li>
                ))}
              </ul>
            </section>
          )
        );
      })}
    </>
  );
}

const headingClass = 'text-[14px] leading-5 font-semibold text-text';
const hintClass = 'text-[14px] leading-5 text-text2';

/**
 * Previews the Score Calculator: playable types run on sample players, keeping nothing. It says
 * which inputs rules give or players type. Otherwise, why not.
 */
export function CalculatorBody({
  card,
  name,
  cardKey,
  seats,
}: {
  card: CalculatorJson;
  name: string;
  /** The game, and its part after a dot. */
  cardKey: string;
  /** The setup card's counts, when the game has one. */
  seats: { min: number; max: number } | undefined;
}) {
  if (card.type === 'none' || card.type === 'needs-custom')
    return (
      <div className="flex flex-col gap-3 px-4 py-3">
        {card.type === 'needs-custom' && (
          <p className={hintClass}>
            None of the calculators here (scoreboard, score sheet, teams) fits this game, so a new one has to be built.
          </p>
        )}
        <CalculatorNote game={name} calculator={card} ruleLines={[]} link={false} />
      </div>
    );
  return (
    <>
      <div className="flex flex-col gap-3 px-4 py-3">
        <div>
          <h3 className={headingClass}>Live preview</h3>
          <p className={hintClass}>Try it with sample players. Nothing here is saved.</p>
        </div>
        <CalculatorPreview card={card} name={name} cardKey={cardKey} />
      </div>
      <div className="border-t border-border">
        <div className="px-4 py-3">
          <h3 className={headingClass}>Inputs</h3>
          <p className={hintClass}>What the calculator is given, and whether the scoring rules give each value.</p>
        </div>
        <ul>
          {calculatorInputs(card, seats).map((input) => (
            <li key={input.text} className={lineClass}>
              <span className="min-w-0 flex-1">
                {input.text}
                {input.note !== null && <span className={noteClass}>{input.note}</span>}
                {input.sources[0] && <Quote quote={input.sources[0].quote} line={input.text} />}
              </span>
              {input.sources[0] && <Chip page={input.sources[0].page} endPage={input.sources[0].endPage} />}
              <MoreEvidence sources={input.sources} line={input.text} />
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
