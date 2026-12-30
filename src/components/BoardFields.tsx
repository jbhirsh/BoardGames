// The fields of the scoreboard pad's round form (ScoreboardPad.tsx).
import type { RoundPick } from '../data/sheetPads';
import { cleanInput } from '../utils/scoreInput';
import { Choice } from './RoundsParts';
import ScoreInput from './ScoreInput';
import { TEAM_TEXT } from './timerClasses';
import { hintClass, playerLabelClass, rowClass } from './scorePadClasses';
import type { BoardDraft, Scoreboard } from './boardForm';
import { must } from '../../shared/must.ts';

const toneOf = (i: number) => TEAM_TEXT[i % TEAM_TEXT.length];

/** The score a round brings: a bare number, or with a sign where the game allows below zero. */
const SCORE_MAX = 9999;

export default function BoardFields({
  formId,
  rules,
  draft,
  onDraft,
  shown,
  picks,
}: {
  formId: string;
  rules: Scoreboard;
  draft: BoardDraft;
  onDraft: (change: (d: BoardDraft) => BoardDraft) => void;
  shown: string[];
  /** The picks this table is asked, and nothing for a game whose scores are typed. */
  picks: readonly RoundPick[] | undefined;
}) {
  const shot = draft.moon >= 0;
  const named = shown.map((n, i) => ({ value: i, name: n, tone: toneOf(i) }));
  /** Naming a player takes them out of the later picks, which are asked again. */
  const name = (k: number, player: number) =>
    onDraft((d) => ({
      ...d,
      named: must(picks).map((_, j) => (j === k ? player : d.named[j] === player ? null : (d.named[j] ?? null))),
    }));
  return (
    <>
      {picks?.map((pick, k) => {
        const earlier = draft.named.slice(0, k);
        // A later pick shows once the ones before it are made.
        if (earlier.filter((n) => n !== null).length < k) return null;
        return (
          <Choice
            key={pick.id}
            label={pick.label}
            options={named.filter((o) => !earlier.includes(o.value))}
            value={draft.named[k] ?? null}
            onChange={(player) => name(k, player)}
          />
        );
      })}
      {rules.wentOut && (
        <Choice
          label="Who went out?"
          options={named}
          value={draft.out}
          onChange={(out) => onDraft((d) => ({ ...d, out }))}
        />
      )}
      {rules.handTotal?.moon && (
        <Choice
          label="Did anyone shoot the moon?"
          options={[{ value: -1, name: 'No' }, ...named]}
          value={draft.moon}
          onChange={(moon) => onDraft((d) => ({ ...d, moon }))}
        />
      )}
      {shot && (
        <p className={hintClass}>
          {shown[draft.moon]} scores 0 and everyone else {must(rules.handTotal).points}.
        </p>
      )}
      {shown.map((n, i) =>
        picks || shot || (rules.wentOut && (draft.out === null || draft.out === i)) ? null : (
          <div key={i} className={rowClass}>
            <label className={`${playerLabelClass} ${toneOf(i)}`} htmlFor={`${formId}-box-${i}`} data-lint-input>
              {n}
            </label>
            <ScoreInput
              id={`${formId}-box-${i}`}
              unit="pts"
              negative={rules.negatives}
              value={must(draft.boxes[i])}
              onChange={(e) =>
                onDraft((d) => ({
                  ...d,
                  boxes: d.boxes.map((b, j) =>
                    j === i ? cleanInput(e.target.value, rules.negatives === true, SCORE_MAX) : b,
                  ),
                }))
              }
            />
          </div>
        ),
      )}
    </>
  );
}
