import { useMemo, useState } from 'react';
import { countMatters, supportedCount } from '../data/setupLines';
import type { SetupCard, SetupLine } from '../data/setupTypes';
import { useSavedState } from './useSavedState';
import { must } from '../../shared/must.ts';

/** What a game's setup card shows and does (#424), a tab of the Rule Helper card (#624). */
export interface SetupCardState {
  card: SetupCard;
  /** The lines' count: filter's, else card tap; null until known. */
  players: number | null;
  /** The reader's own count, if known. `players` differs on a card the same at every count. */
  seated: number | null;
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
  /** Unticks every line, at every count, for the next game. */
  restart: () => void;
}

/**
 * Ticked line ids per game (`gameroom:setup:<slug>`), kept as stored, since a pending card
 * shouldn't lose ticks.
 */
function useTicks(slug: string) {
  return useSavedState<string[]>(`gameroom:setup:${slug}`, [], (stored) =>
    Array.isArray(stored) ? stored.filter((id: unknown): id is string => typeof id === 'string') : null,
  );
}

/** All line ids at any count and level; other ticks don't count. */
function idsOf(card: SetupCard | undefined): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const n of card?.counts ?? [])
    for (const experienced of [false, true]) for (const l of must(card).lines(n, experienced)) ids.add(l.id);
  return ids;
}

/**
 * A game's setup card state, or null. Its count is this visit's tap, the filter's or the last
 * saved, if the card covers it. Taps leave the filter alone. `every` names lines `card` was cut
 * from, whose ticks stay.
 */
export function useSetupCard(
  slug: string,
  filterPlayers: number,
  card?: SetupCard,
  every?: readonly { id: string }[],
): SetupCardState | null {
  const [saved, setSaved] = useTicks(slug);
  const known = useMemo(() => new Set([...idsOf(card), ...(every ?? []).map((l) => l.id)]), [card, every]);
  const [chosen, setChosen] = useState<number | null>(null);
  const [level, setLevel] = useSavedState<boolean>(`gameroom:setup:${slug}:experienced`, false, (stored) =>
    typeof stored === 'boolean' ? stored : null,
  );
  const [lastUsed, setLastUsed] = useSavedState<number | null>(`gameroom:setup:${slug}:players`, null, (stored) =>
    typeof stored === 'number' ? stored : null,
  );

  if (!card) return null;

  // A card whose steps are the same at every count has none to ask for.
  const seated =
    supportedCount(card, chosen ?? 0) ??
    supportedCount(card, filterPlayers) ??
    (lastUsed !== null && card.counts.includes(lastUsed) ? lastUsed : null);
  const players = countMatters(card) ? seated : must(card.counts[0]);
  const hasLevels = card.levels === true;
  const experienced = hasLevels && level;
  const lines = players === null ? [] : card.lines(players, experienced);
  const ticked = new Set(saved.filter((id) => known.has(id)));

  return {
    card,
    players,
    seated,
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
      if (seated !== null) setLastUsed(seated);
    },
    restart: () => setSaved([]),
  };
}
