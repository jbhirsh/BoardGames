import { useMemo, useState } from 'react';
import { countMatters, setupCardFor, supportedCount, type SetupCard, type SetupLine } from '../data/setup';
import { useSavedState } from './useSavedState';

/** What a game's setup card shows and does (#424), a tab of the Rule Helper card (#624). */
export interface SetupCardState {
  card: SetupCard;
  /** The count the lines are for, or null until one is known: the filter's, else the one tapped on the card. */
  players: number | null;
  /** The card is asking for the count: none is known (Catan's asks, and opens the Rule Helper on it). */
  picking: boolean;
  /** The card has a New players / Experienced choice (Catan, Pandemic). */
  hasLevels: boolean;
  /** Experienced is chosen; New players otherwise. */
  experienced: boolean;
  /** Pick New players (false) or Experienced (true). */
  setExperienced: (experienced: boolean) => void;
  lines: readonly SetupLine[];
  ticked: ReadonlySet<string>;
  /** Every line of the count in view is ticked. */
  done: boolean;
  /** A count tapped on the picker: the card's alone, never the filter's. */
  choose: (players: number) => void;
  /** A line ticked or unticked. */
  tick: (id: string) => void;
}

/**
 * The ticks, kept per game on this device (`gameroom:setup:<slug>`) as the
 * ids of the lines ticked. They are kept as stored: the card in view may
 * still be the one written in code while the approved one is on its way
 * (#575), so dropping the ids it lacks would lose the approved card's ticks.
 */
function useTicks(slug: string) {
  return useSavedState<string[]>(`gameroom:setup:${slug}`, [], (stored) =>
    Array.isArray(stored) ? stored.filter((id: unknown): id is string => typeof id === 'string') : null,
  );
}

/** Every line id of `card`, at any count and level: a tick for any other id is no tick of its. */
function idsOf(card: SetupCard | undefined): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const n of card?.counts ?? [])
    for (const experienced of [false, true]) for (const l of card!.lines(n, experienced)) ids.add(l.id);
  return ids;
}

/**
 * The state of a game's setup card, or null for a game without one. The
 * count is the one tapped on the card this visit, else the player filter's
 * where the card covers it, else the one last ticked or tapped here (kept
 * per game on this device, so a reload which has lost the filter still knows
 * what the ticks were for), else asked for on the card. A count tapped there
 * is the card's alone: the filter keeps its own. Every hook is called
 * whether or not the game has a card.
 */
export function useSetupCard(slug: string, filterPlayers: number, stored?: SetupCard): SetupCardState | null {
  // The card the owner approved wins over the one written in code (#575), and asks for a count on
  // opening only where that one did: switching a card must not start opening the Rule Helper.
  const code = setupCardFor(slug);
  const card = useMemo(
    () => (stored && code ? { ...stored, asks: code.asks === true } : (stored ?? code)),
    [stored, code],
  );
  const [saved, setSaved] = useTicks(slug);
  const known = useMemo(() => idsOf(card), [card]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [level, setLevel] = useSavedState<boolean>(`gameroom:setup:${slug}:experienced`, false, (stored) =>
    typeof stored === 'boolean' ? stored : null,
  );
  const [lastUsed, setLastUsed] = useSavedState<number | null>(`gameroom:setup:${slug}:players`, null, (stored) =>
    typeof stored === 'number' ? stored : null,
  );

  if (!card) return null;

  // A card whose steps are the same at every count has none to ask for.
  const players = countMatters(card)
    ? (chosen ?? supportedCount(card, filterPlayers) ?? (card.counts.includes(lastUsed!) ? lastUsed : null))
    : card.counts[0]!;
  const hasLevels = card.levels === true;
  const experienced = hasLevels && level;
  const lines = players === null ? [] : card.lines(players, experienced);
  const ticked = new Set(saved.filter((id) => known.has(id)));

  return {
    card,
    players,
    picking: card.asks === true && players === null,
    hasLevels,
    experienced,
    setExperienced: setLevel,
    lines,
    ticked,
    done: lines.length > 0 && lines.every((l) => ticked.has(l.id)),
    choose: (n) => {
      setChosen(n);
      setLastUsed(n);
    },
    tick: (id) => {
      const next = ticked.has(id) ? [...ticked].filter((t) => t !== id) : [...ticked, id];
      setSaved(next);
      setLastUsed(players);
    },
  };
}
