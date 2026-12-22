import { useCallback, useEffect, useId, useState } from 'react';
import type { CalculatorJson } from '../data/gameCards';
import type { RuleLine } from '../data/scoreCalculators';
import { ordinal, places as placesOf } from '../utils/standings';
import { cleanInput } from '../utils/scoreInput';
import { useStorage } from '../hooks/useStorage';
import { categoryPoints, rateNote, sheetTotals } from '../utils/generatedPads';
import PlayerScorePad, { ScoreSheet, type Fields, type PadPlayer } from './PlayerScorePad';
import ScoreInput, { LockedField } from './ScoreInput';
import {
  checkClass,
  checkboxClass,
  dividedClass,
  noteClass,
  inputWrapClass,
  labelClass,
  labelNoteClass,
  labelTextClass,
  notesClass,
  rowClass,
} from './scorePadClasses';

type Sheet = Extract<CalculatorJson, { type: 'sheet' }>;

/** A player at the sheet: what was typed in each category's box, by the category's id. */
interface SheetPlayer extends PadPlayer {
  values: Record<string, string>;
}

const blank = (): Fields<SheetPlayer> => ({ values: {} });
// A saved `values` of null or nothing throws in Object.values, which the pad's loader reads as no saved game.
const valid = (p: Record<string, unknown>) =>
  typeof p.values === 'object' && Object.values(p.values as object).every((v: unknown) => typeof v === 'string');

/** Who holds what, as saved: a category id's player id, kept for the card's held categories only. */
function readHeld(text: string | null, rules: Sheet): Record<string, number> {
  try {
    const saved = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
    const held = new Set(rules.categories.flatMap((c) => (c.held === null ? [] : [c.id])));
    return Object.fromEntries(
      Object.entries(saved ?? {}).filter((e): e is [string, number] => held.has(e[0]) && Number.isInteger(e[1])),
    );
  } catch {
    return {};
  }
}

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
  part,
  rules,
  seats,
  ruleLines,
}: {
  slug: string;
  /** The game inside `slug` these are for, when it has cards of its own (#575). */
  part?: string;
  rules: Sheet;
  seats: { min: number; max: number };
  ruleLines: (players: number) => readonly RuleLine[];
}) {
  const unit = 'pts';
  const form = useId();
  const storage = useStorage();
  const saveAs = part ? `${slug}.${part}` : slug;
  const heldKey = `gameroom:score:card:${saveAs}:held`;
  // Who holds each held category (Longest Road), by player id: one player at a time, so a tick moves it.
  const [held, setHeld] = useState<Record<string, number>>(() => readHeld(storage.get(heldKey), rules));
  useEffect(() => {
    storage.set(heldKey, JSON.stringify(held));
  }, [storage, heldKey, held]);
  // A player taken out, or a game that started over, holds nothing: a new player never inherits an id's points.
  const keepHolders = useCallback(
    (ids: number[]) =>
      setHeld((prev) => {
        const kept = Object.entries(prev).filter(([, who]) => ids.includes(who));
        return kept.length === Object.keys(prev).length ? prev : Object.fromEntries(kept);
      }),
    [],
  );
  const holdsOf = (id: number) => Object.keys(held).filter((c) => held[c] === id);
  return (
    <PlayerScorePad<SheetPlayer>
      storageKey={`gameroom:score:card:${saveAs}`}
      minPlayers={seats.min}
      maxPlayers={seats.max}
      blank={blank}
      valid={valid}
      hasScores={(p) => Object.values(p.values).some((v) => v !== '') || holdsOf(p.id).length > 0}
      unit={unit}
      total={(p) => sheetTotals(rules, p.values, holdsOf(p.id)).total}
      onNewGame={() => setHeld({})}
      onPlayers={keepHolders}
      onClear={(id) => setHeld((prev) => Object.fromEntries(Object.entries(prev).filter(([, who]) => who !== id)))}
      form={(player, update) =>
        rules.categories.map((c) => {
          const id = `${form}-${c.id}`;
          if (c.held !== null)
            return (
              <label key={c.id} className={`sc-row ${checkClass} ${dividedClass}`}>
                <input
                  type="checkbox"
                  className={checkboxClass}
                  checked={held[c.id] === player.id}
                  onChange={(e) =>
                    setHeld((prev) => {
                      const rest = Object.fromEntries(Object.entries(prev).filter(([id]) => id !== c.id));
                      return e.target.checked ? { ...rest, [c.id]: player.id } : rest;
                    })
                  }
                />
                <span>
                  {c.label}
                  <span className={noteClass}>
                    {c.held} {c.held === 1 ? 'point' : 'points'} to whoever holds it; ticking it here takes it from the
                    player who had it
                  </span>
                </span>
              </label>
            );
          const set = (text: string) => update({ values: { ...player.values, [c.id]: cleanInput(text, false, 9999) } });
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
        const sheets = players.map((p) => sheetTotals(rules, p.values, holdsOf(p.id)));
        const totals = sheets.map((s) => s.total);
        const placed = placesOf(rules.direction === 'low' ? totals.map((t) => -t) : totals);
        const scored = players.some((p) => Object.values(p.values).some((v) => v !== '') || holdsOf(p.id).length > 0);
        return (
          <ScoreSheet
            players={players}
            rows={rules.categories.map((c, k) => ({
              key: c.id,
              label: c.label,
              cells: sheets.map((s) => s.points[k]),
            }))}
            totals={totals}
            scores={totals}
            places={placed.map((p) => (scored ? ordinal(p) : '–'))}
            won={placed.map((p) => scored && p === 1)}
            unit={unit}
          />
        );
      }}
      rules={{ lines: ruleLines, slug, part }}
    />
  );
}
