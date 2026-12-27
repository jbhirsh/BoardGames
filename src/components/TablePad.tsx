import { useEffect, useId, useState } from 'react';
import type { PadSpec } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useStorage } from '../hooks/useStorage';
import { padTotals } from '../utils/pad';
import { useConfirm } from './ConfirmSheet';
import PadFields from './PadFields';
import ScoringRules from './ScoringRules';
import { formClass, panelClass, quietButtonClass, totalClass } from './scorePadClasses';

/** The table's boxes as saved, or none. */
function readValues(text: string | null): Record<string, string> {
  try {
    const saved: unknown = JSON.parse(text ?? 'null');
    return Object.fromEntries(
      Object.entries((saved ?? {}) as object).filter((e): e is [string, string] => typeof e[1] === 'string'),
    );
  } catch {
    return {};
  }
}

/**
 * The one pad for a game the whole table scores together (Arkham Horror).
 * It has one sheet and one total, and no places, as nobody is ranked.
 */
export default function TablePad({
  spec,
  storageKey,
  ruleLines,
  slug,
  art,
}: {
  spec: PadSpec;
  storageKey: string;
  ruleLines: readonly RuleLine[];
  slug: string;
  art?: string;
}) {
  const form = useId();
  const storage = useStorage();
  const { ask, dialog } = useConfirm();
  const [values, setValues] = useState(() => readValues(storage.get(storageKey)));
  useEffect(() => {
    storage.set(storageKey, JSON.stringify(values));
  }, [storage, storageKey, values]);
  const scored = Object.values(values).some((v) => v !== '');
  const newGame = () => {
    const start = () => setValues({});
    if (!scored) start();
    else ask({ title: 'Start a new game?', body: 'Every score is cleared.', yes: 'Start over', run: start });
  };
  return (
    <>
      {dialog}
      <section className={panelClass} aria-label="Team score">
        <div className={formClass}>
          <PadFields
            spec={spec}
            form={form}
            art={art}
            values={values}
            onValue={(id, text) => setValues((prev) => ({ ...prev, [id]: text }))}
            holds={() => false}
            onHold={() => {}}
          />
          <div className={totalClass}>
            <span>Team score</span>
            <span className="text-[22px] text-blue">{padTotals(spec, values).total} pts</span>
          </div>
        </div>
      </section>
      <ScoringRules lines={ruleLines} slug={slug} />
      <div className="mt-3 flex gap-3 max-sm:mt-6 max-sm:pb-[env(safe-area-inset-bottom,0px)]">
        <button type="button" className={`${quietButtonClass} flex-1`} onClick={newGame}>
          New game
        </button>
      </div>
    </>
  );
}
