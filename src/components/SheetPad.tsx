import { useId } from 'react';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { ordinal, places as placesOf } from '../utils/standings';
import { cleanInput } from '../utils/scoreInput';
import { categoryPoints, rateNote, sheetTotals } from '../utils/generatedPads';
import PlayerScorePad, { ScoreSheet, type Fields, type PadPlayer } from './PlayerScorePad';
import ScoreInput, { LockedField } from './ScoreInput';
import ScoringRules from './ScoringRules';
import { inputWrapClass, labelClass, labelNoteClass, labelTextClass, notesClass, rowClass } from './scorePadClasses';

type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;

/** A player at the sheet: what was typed in each category's box, by the category's id. */
interface SheetPlayer extends PadPlayer {
  values: Record<string, string>;
}

const blank = (): Fields<SheetPlayer> => ({ values: {} });
// A saved `values` of null or nothing throws in Object.values, which the pad's loader reads as no saved game.
const valid = (p: Record<string, unknown>) =>
  typeof p.values === 'object' && Object.values(p.values as object).every((v: unknown) => typeof v === 'string');

/**
 * The Score Calculator of a game whose stored card (data/gameCards.ts) is a
 * score sheet: a player at a time, a box for each category the rulebook
 * scores (PlayerScorePad, as 7 Wonders is). A category with a rate takes a
 * count and shows the points it comes to in a locked box beside it; the
 * others take the points as typed. Then Results, a sheet like the printed
 * pad. The rules are the game's Scoring Rules card, closed under it.
 */
export default function SheetPad({
  slug,
  rules,
  seats,
  ruleLines,
}: {
  slug: string;
  rules: Sheet;
  seats: { min: number; max: number };
  ruleLines: readonly RuleLine[];
}) {
  const unit = 'pts';
  const form = useId();
  return (
    <>
      <PlayerScorePad<SheetPlayer>
        storageKey={`gameroom:score:card:${slug}`}
        minPlayers={seats.min}
        maxPlayers={seats.max}
        blank={blank}
        valid={valid}
        hasScores={(p) => Object.values(p.values).some((v) => v !== '')}
        unit={unit}
        total={(p) => sheetTotals(rules, p.values).total}
        form={(player, update) =>
          rules.categories.map((c) => {
            const id = `${form}-${c.id}`;
            const set = (text: string) =>
              update({ values: { ...player.values, [c.id]: cleanInput(text, false, 9999) } });
            return (
              <div key={c.id} className={`sc-row ${rowClass}`}>
                <label className={labelClass} htmlFor={id}>
                  <span className={labelTextClass}>
                    {c.label}
                    {c.rate && (
                      <span className={notesClass}>
                        <span className={labelNoteClass} id={`${id}-note`} aria-hidden="true">
                          {rateNote({ ...c, rate: c.rate })}
                        </span>
                      </span>
                    )}
                  </span>
                </label>
                <div className={inputWrapClass}>
                  <ScoreInput
                    id={id}
                    unit={c.rate ? 'items' : unit}
                    value={player.values[c.id] ?? ''}
                    describedBy={c.rate ? `${id}-note` : undefined}
                    onChange={(e) => set(e.target.value)}
                  />
                  {c.rate && (
                    <LockedField
                      id={`${id}-pts`}
                      label={`${c.label} points`}
                      text={`${categoryPoints(c, player.values[c.id])} ${unit}`}
                    />
                  )}
                </div>
              </div>
            );
          })
        }
        results={(players) => {
          const sheets = players.map((p) => sheetTotals(rules, p.values));
          const totals = sheets.map((s) => s.total);
          const placed = placesOf(rules.direction === 'low' ? totals.map((t) => -t) : totals);
          const scored = players.some((p) => Object.values(p.values).some((v) => v !== ''));
          return (
            <ScoreSheet
              players={players}
              rows={rules.categories.map((c, k) => ({
                key: c.id,
                label: c.label,
                cells: sheets.map((s) => s.points[k]),
              }))}
              totals={totals}
              places={placed.map((p) => (scored ? ordinal(p) : '–'))}
              won={placed.map((p) => scored && p === 1)}
              unit={unit}
            />
          );
        }}
      />
      {ruleLines.length > 0 && <ScoringRules slug={slug} lines={ruleLines} />}
    </>
  );
}
