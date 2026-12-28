import { useEffect, useState } from 'react';
import type { PadSpec } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useStorage } from '../hooks/useStorage';
import { padTotals, unitIn } from '../utils/pad';
import { useConfirm } from './ConfirmSheet';
import ScoreTable, { type Square } from './ScoreTable';
import ScoringRules from './ScoringRules';

/** The table's squares as saved, or none. */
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

/** The score sheet for a game the whole table scores together (Arkham Horror): one column, no places. */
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
  const storage = useStorage();
  const { ask, dialog } = useConfirm();
  const [values, setValues] = useState(() => readValues(storage.get(storageKey)));
  const [open, setOpen] = useState<Square | null>(null);
  useEffect(() => {
    storage.set(storageKey, JSON.stringify(values));
  }, [storage, storageKey, values]);
  const newGame = () => {
    const run = () => {
      setValues({});
      setOpen(null);
    };
    if (Object.values(values).some((v) => v !== ''))
      ask({ title: 'Start a new game?', body: 'Every score is cleared.', yes: 'Start over', run });
    else run();
  };
  const { total } = padTotals(spec.fields, values);
  return (
    <>
      {dialog}
      <ScoreTable
        fields={spec.fields}
        seats={[{ id: 0, name: 'Team score', values, holds: [], total }]}
        unit={spec.unit ?? unitIn(ruleLines)}
        rules={{ lines: ruleLines, slug }}
        art={art}
        cover={spec.cover}
        open={open}
        onOpen={setOpen}
        onValue={(_, id, text) => setValues((prev) => ({ ...prev, [id]: text }))}
        onHold={() => {}}
        onDone={() => {}}
        onNew={newGame}
      />
      <ScoringRules lines={ruleLines} slug={slug} />
    </>
  );
}
