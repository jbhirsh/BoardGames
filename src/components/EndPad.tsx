import { useCallback, useEffect, useId, useState } from 'react';
import type { PadSpec } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { useStorage } from '../hooks/useStorage';
import { padPlaces, padTotals } from '../utils/pad';
import { ordinal } from '../utils/standings';
import PadFields from './PadFields';
import PadIcon from './PadIcon';
import PlayerScorePad, { ScoreSheet, type Fields, type PadPlayer } from './PlayerScorePad';

/** A player at the pad: what was entered in each field's box, by the field's id. */
interface EndPlayer extends PadPlayer {
  values: Record<string, string>;
}

const blank = (): Fields<EndPlayer> => ({ values: {} });
// A saved `values` of null or nothing throws in Object.values, which the pad's loader reads as no saved game.
const valid = (p: Record<string, unknown>) =>
  typeof p.values === 'object' && Object.values(p.values as object).every((v: unknown) => typeof v === 'string');

/** Who holds what, as saved: a field id's player id, kept for the pad's held fields only. */
function readHeld(text: string | null, spec: PadSpec): Record<string, number> {
  try {
    const saved = JSON.parse(text ?? 'null') as Record<string, unknown> | null;
    const held = new Set(spec.fields.flatMap((f) => (f.input === 'holder' ? [f.id] : [])));
    return Object.fromEntries(
      Object.entries(saved ?? {}).filter((e): e is [string, number] => held.has(e[0]) && Number.isInteger(e[1])),
    );
  } catch {
    return {};
  }
}

/**
 * The one pad for a game scored once, at the end (data/pads.ts).
 * It is PlayerScorePad with a box per field, then a printed-style Results and Scoring Rules.
 */
export default function EndPad({
  spec,
  storageKey,
  seats,
  startCount,
  ruleLines,
  slug,
  part,
  art,
}: {
  spec: PadSpec;
  /** Where the game in progress is kept. */
  storageKey: string;
  seats: { min: number; max: number };
  /** The players a new game starts with (usePadPlayers), within the seats. */
  startCount?: number;
  ruleLines: (players: number) => readonly RuleLine[];
  slug: string;
  part?: string;
  /** The game's cover, for the fields' crops. */
  art?: string;
}) {
  const unit = 'pts';
  const form = useId();
  const storage = useStorage();
  const heldKey = `${storageKey}:held`;
  // Who holds each held field (Longest Road), by player id: one player at a time, so a tick moves it.
  const [held, setHeld] = useState<Record<string, number>>(() => readHeld(storage.get(heldKey), spec));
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
  const holdsOf = (id: number) => Object.keys(held).filter((f) => held[f] === id);
  const hasScores = (p: EndPlayer) => Object.values(p.values).some((v) => v !== '') || holdsOf(p.id).length > 0;
  return (
    <PlayerScorePad<EndPlayer>
      storageKey={storageKey}
      minPlayers={seats.min}
      maxPlayers={seats.max}
      startCount={startCount}
      blank={blank}
      valid={valid}
      hasScores={hasScores}
      unit={unit}
      total={(p) => padTotals(spec, p.values, holdsOf(p.id)).total}
      onNewGame={() => setHeld({})}
      onPlayers={keepHolders}
      onClear={(id) => setHeld((prev) => Object.fromEntries(Object.entries(prev).filter(([, who]) => who !== id)))}
      form={(player, update) => (
        <PadFields
          spec={spec}
          form={form}
          art={art}
          values={player.values}
          onValue={(id, text) => update({ values: { ...player.values, [id]: text } })}
          holds={(id) => held[id] === player.id}
          onHold={(id, on) =>
            setHeld((prev) => {
              const rest = Object.fromEntries(Object.entries(prev).filter(([field]) => field !== id));
              return on ? { ...rest, [id]: player.id } : rest;
            })
          }
        />
      )}
      results={(players) => {
        const sheets = players.map((p) => padTotals(spec, p.values, holdsOf(p.id)));
        const totals = sheets.map((s) => s.total);
        const placed = padPlaces(spec, sheets);
        const scored = players.some(hasScores);
        return (
          <ScoreSheet
            players={players}
            rows={spec.fields.map((f, k) => ({
              key: f.id,
              label: f.icon ? (
                <span className="flex items-center gap-2">
                  <PadIcon icon={f.icon} art={art} cover={spec.cover} />
                  {f.label}
                </span>
              ) : (
                f.label
              ),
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
