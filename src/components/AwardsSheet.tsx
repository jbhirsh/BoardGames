import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import type { FoundAward } from '../client/adminApi';
import type { Award } from '../data/types';
import { AWARD_RESULTS, awardKey, isWin, mergeAwards, type OwnAward } from '../utils/awards';
import Notice from './Notice';
import Segmented from './Segmented';
import SheetFrame from './SheetFrame';
import { useLeaveGuard } from '../hooks/useLeaveGuard';
import { fieldClass, sheetMainClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';

const cardClass = 'divide-y divide-border rounded-xl border border-border bg-surface';
const headingClass = 'px-1 pb-1.5 text-[12px] font-semibold text-text2 uppercase';
const yearClass = 'w-11 flex-none text-[14px] text-text2 tabular-nums';

/** One award as a row: its year, its name, and (for anything but a win) how it placed underneath. */
function AwardLine({ award, note, children }: { award: Award; note?: string; children?: ReactNode }) {
  return (
    <li className="flex min-h-12 items-center gap-3 px-3 py-2">
      <span className={yearClass}>{award.year ?? ''}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[14px] text-text">{award.name}</span>
        {!isWin(award.result) && <span className="block text-[12px] text-text2">{award.result}</span>}
        {note && <span className="block truncate text-[12px] text-text3">{note}</span>}
      </span>
      {children}
    </li>
  );
}

/** The form that adds one award: its name, its year and how it placed. Not a `<form>`: it sits inside the edit sheet's own. */
function AddAward({
  thisYear,
  taken,
  onAdd,
  onClose,
}: {
  thisYear: number;
  taken: (name: string, year: number) => boolean;
  onAdd: (award: OwnAward) => void;
  onClose: () => void;
}) {
  const uid = useId();
  const [name, setName] = useState('');
  const [year, setYear] = useState('');
  const [result, setResult] = useState<string>('Winner');
  const [error, setError] = useState<string | null>(null);
  const guard = useLeaveGuard(name.trim() !== '' || year !== '');

  const add = () => {
    const y = Number(year);
    if (name.trim() === '') return setError('Give the award a name');
    if (!Number.isInteger(y) || y < 1900 || y > thisYear + 1)
      return setError(`The year is between 1900 and ${thisYear + 1}`);
    if (taken(name.trim(), y)) return setError('That award and year is already listed');
    onAdd({ name: name.trim(), year: y, result });
  };
  const enter = (e: KeyboardEvent) => {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    add();
  };
  return (
    <>
      <SheetFrame
        title="Add award"
        onClose={() => guard.leave(onClose)}
        footer={
          <button type="button" className={sheetMainClass} onClick={add}>
            Add
          </button>
        }
      >
        <div className="flex flex-col gap-3">
          <div>
            <label className="mb-1 block text-[12px] text-text2" htmlFor={`${uid}-name`}>
              Award
            </label>
            <input
              id={`${uid}-name`}
              className={`${fieldClass} h-11 w-full`}
              value={name}
              maxLength={200}
              placeholder="Award name"
              onChange={(e) => setName(e.target.value)}
              onKeyDown={enter}
            />
          </div>
          <div>
            <label className="mb-1 block text-[12px] text-text2" htmlFor={`${uid}-year`}>
              Year
            </label>
            <input
              id={`${uid}-year`}
              className={`${fieldClass} h-11 w-full`}
              inputMode="numeric"
              value={year}
              maxLength={4}
              placeholder="Year"
              onChange={(e) => setYear(e.target.value.replace(/\D/g, ''))}
              onKeyDown={enter}
            />
          </div>
          <Segmented
            radio
            fill
            label="Result"
            value={result}
            onChange={setResult}
            items={[...AWARD_RESULTS].map((r) => ({ key: r, label: r }))}
          />
          {error && <Notice tone="error">{error}</Notice>}
        </div>
      </SheetFrame>
      {guard.dialog}
    </>
  );
}

/**
 * The Awards sheet: Generate's finds ticked, removable "Yours", read-only
 * BGG's. Nothing saves here; Save sends the list.
 */
export default function AwardsSheet({
  name,
  own,
  bgg,
  found,
  thisYear,
  onChange,
  onDismissFound,
  onClose,
}: {
  name: string;
  own: readonly OwnAward[];
  /** BoardGameGeek's honours for the game, newest first. */
  bgg: readonly Award[];
  /** What Generate found and the list doesn't hold yet; null when it hasn't run. */
  found: readonly FoundAward[] | null;
  thisYear: number;
  onChange: (own: OwnAward[]) => void;
  onDismissFound: () => void;
  onClose: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const keyOf = (a: OwnAward) => awardKey(a.name, a.year);
  // BoardGameGeek's own list: an award it already has isn't added again (the server refuses it too).
  const listed = new Set(bgg.map((a) => awardKey(a.name, a.year ?? 0)));
  const ticked = (found ?? []).filter((a) => !skipped.has(keyOf(a)));

  return (
    <>
      <SheetFrame
        title="Awards"
        label={`Awards for ${name}`}
        onClose={onClose}
        footer={
          <button type="button" className={sheetMainClass} onClick={onClose}>
            Done
          </button>
        }
      >
        <div className="flex flex-col gap-4">
          {found && found.length === 0 && <Notice tone="info">Nothing new found</Notice>}
          {found && found.length > 0 && (
            <section aria-label="Found">
              <h3 className={headingClass}>Found</h3>
              <ul className={cardClass}>
                {found.map((a) => (
                  <AwardLine key={keyOf(a)} award={a} note={a.source}>
                    <label
                      className={`relative flex size-6 flex-none cursor-pointer items-center justify-center ${tapTargetClass}`}
                    >
                      <input
                        type="checkbox"
                        className="size-5 cursor-pointer accent-blue-fill"
                        aria-label={`Add ${a.name} ${a.year}`}
                        checked={!skipped.has(keyOf(a))}
                        onChange={() =>
                          setSkipped((prev) => {
                            const next = new Set(prev);
                            if (!next.delete(keyOf(a))) next.add(keyOf(a));
                            return next;
                          })
                        }
                      />
                    </label>
                  </AwardLine>
                ))}
              </ul>
              <div className="mt-2 grid grid-cols-2 gap-3">
                <button
                  type="button"
                  className="h-11 cursor-pointer rounded-xl border border-border bg-transparent text-[14px] text-dark can-hover:hover:bg-bg3"
                  onClick={onDismissFound}
                >
                  Not these
                </button>
                <button
                  type="button"
                  className={sheetMainClass}
                  disabled={ticked.length === 0}
                  onClick={() => {
                    onChange(mergeAwards(own, ticked));
                    onDismissFound();
                  }}
                >
                  {`Add ${ticked.length}`}
                </button>
              </div>
            </section>
          )}

          <section aria-label="Yours">
            <h3 className={headingClass}>Yours</h3>
            <ul className={cardClass}>
              {own.map((a) => (
                <AwardLine key={keyOf(a)} award={a}>
                  <button
                    type="button"
                    className={`flex size-6 flex-none cursor-pointer items-center justify-center text-text3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`}
                    aria-label={`Remove ${a.name} ${a.year}`}
                    onClick={() => onChange(own.filter((x) => keyOf(x) !== keyOf(a)))}
                  >
                    <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="size-4">
                      <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                    </svg>
                  </button>
                </AwardLine>
              ))}
              <li>
                <button
                  type="button"
                  className="flex min-h-12 w-full cursor-pointer items-center gap-3 px-3 text-left text-[14px] text-blue focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue can-hover:hover:bg-bg3/50"
                  aria-haspopup="dialog"
                  onClick={() => setAdding(true)}
                >
                  <span className={yearClass} aria-hidden="true">
                    +
                  </span>
                  Add award
                </button>
              </li>
            </ul>
          </section>

          {bgg.length > 0 && (
            <section aria-label="From BoardGameGeek">
              <h3 className={headingClass}>From BoardGameGeek</h3>
              <ul className={cardClass}>
                {bgg.map((a) => (
                  <AwardLine key={`${a.name}:${a.year}:${a.result}`} award={a} />
                ))}
              </ul>
            </section>
          )}
        </div>
      </SheetFrame>
      {adding && (
        <AddAward
          thisYear={thisYear}
          taken={(n, y) => listed.has(awardKey(n, y))}
          onAdd={(a) => {
            onChange(mergeAwards(own, [a]));
            setAdding(false);
          }}
          onClose={() => setAdding(false)}
        />
      )}
    </>
  );
}
