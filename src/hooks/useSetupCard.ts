import { useMemo, useState } from 'react';
import { countMatters, setupCardFor, supportedCount, type SetupCard, type SetupLine } from '../data/setup';
import { useSavedState } from './useSavedState';

/** What a game's setup card shows, and what its button and card do (#424). */
export interface SetupCardState {
  card: SetupCard;
  /** The card is open under the header. */
  open: boolean;
  /** The count the lines are for, or null until one is known: the filter's, else the one tapped on the card. */
  players: number | null;
  /** The card is asking for the count: none is known, or the button's count was tapped. */
  picking: boolean;
  /** The card has a New players / Experienced choice (Catan, Pandemic). */
  hasLevels: boolean;
  /** Experienced is chosen; New players otherwise. */
  experienced: boolean;
  /** Pick New players (false) or Experienced (true). */
  setExperienced: (experienced: boolean) => void;
  lines: readonly SetupLine[];
  ticked: ReadonlySet<string>;
  /** Every line ticked: the list has closed and the button says so. */
  done: boolean;
  /** The Setup button: opens or closes the card, or, once done, unticks everything and reopens it. */
  toggle: () => void;
  /** Close the card (the assistant opening). */
  close: () => void;
  /** A count tapped on the picker: the card's alone, never the filter's. It opens the card unless `reveal` is false (the rules page's table picker sets the count and leaves the card as it is). */
  choose: (players: number, reveal?: boolean) => void;
  /** A line ticked or unticked; the last tick closes the card. */
  tick: (id: string) => void;
}

/**
 * The ticks, kept per game on this device (`gameroom:setup:<slug>`) as the
 * ids of the lines ticked. An id no line of any count has (a line the card
 * has since dropped) is left out when it is read, so a stale tick never
 * counts towards done.
 */
function useTicks(slug: string, card: SetupCard | undefined) {
  const known = useMemo(() => {
    const ids = new Set<string>();
    for (const n of card?.counts ?? [])
      for (const experienced of [false, true]) for (const l of card!.lines(n, experienced)) ids.add(l.id);
    return ids;
  }, [card]);
  return useSavedState<string[]>(`gameroom:setup:${slug}`, [], (stored) =>
    Array.isArray(stored)
      ? stored.filter((id: unknown): id is string => typeof id === 'string' && known.has(id))
      : null,
  );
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
  // A card written in code wins over the one the owner approved (data/gameCards.ts).
  const card = setupCardFor(slug) ?? stored;
  const [saved, setSaved] = useTicks(slug, card);
  // null until the visitor opens or closes the card: a card that asks (Catan's) then opens by itself while no count is known.
  const [openChoice, setOpen] = useState<boolean | null>(null);
  const [chosen, setChosen] = useState<number | null>(null);
  const [level, setLevel] = useSavedState<boolean>(`gameroom:setup:${slug}:experienced`, false, (stored) =>
    typeof stored === 'boolean' ? stored : null,
  );
  const [lastUsed, setLastUsed] = useSavedState<number | null>(`gameroom:setup:${slug}:players`, null, (stored) =>
    typeof stored === 'number' && card?.counts.includes(stored) ? stored : null,
  );

  if (!card) return null;

  // A card whose steps are the same at every count has none to ask for.
  const players = countMatters(card) ? (chosen ?? supportedCount(card, filterPlayers) ?? lastUsed) : card.counts[0]!;
  const open = openChoice ?? (card.asks === true && players === null);
  const hasLevels = card.levels === true;
  const experienced = hasLevels && level;
  const lines = players === null ? [] : card.lines(players, experienced);
  const ticked = new Set(saved);
  const done = lines.length > 0 && lines.every((l) => ticked.has(l.id));

  return {
    card,
    open,
    players,
    picking: open && players === null,
    hasLevels,
    experienced,
    setExperienced: setLevel,
    lines,
    ticked,
    done,
    close: () => setOpen(false),
    toggle: () => {
      if (done) {
        // Done: the button unticks this count's lines and opens the card again.
        const these = new Set(lines.map((l) => l.id));
        setSaved(saved.filter((id) => !these.has(id)));
        setOpen(true);
        return;
      }
      setOpen(!open);
    },
    choose: (n, reveal = true) => {
      setChosen(n);
      if (reveal) setOpen(true);
      setLastUsed(n);
    },
    tick: (id) => {
      const next = ticked.has(id) ? saved.filter((t) => t !== id) : [...saved, id];
      setSaved(next);
      setLastUsed(players);
      if (lines.every((l) => next.includes(l.id))) setOpen(false);
    },
  };
}
