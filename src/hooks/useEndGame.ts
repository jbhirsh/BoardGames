import { useEffect, useState } from 'react';
import type { SafeStorage } from '../client/safeStorage';
import type { PadValues } from '../utils/pad';
import { useStorage } from './useStorage';
import { must } from '../../shared/must.ts';

/** A player at a score sheet: what was entered in each row's square, by the row's id. */
export interface SheetPlayer {
  id: number;
  name: string;
  values: PadValues;
}

interface EndGame {
  players: SheetPlayer[];
  /** Whether Start has locked the names in; a game saved before Start existed is one in play. */
  started: boolean;
  /** Who holds each held row's card (Longest Road), by player id. */
  held: Readonly<Record<string, number>>;
}

let nextPlayerId = 0;
const newPlayer = (n: number): SheetPlayer => ({ id: nextPlayerId++, name: `Player ${n}`, values: {} });
const newGame = (count: number): EndGame => ({
  players: Array.from({ length: count }, (_, i) => newPlayer(i + 1)),
  started: false,
  held: {},
});

const isValues = (v: unknown): v is PadValues =>
  typeof v === 'object' && v !== null && Object.values(v).every((text: unknown) => typeof text === 'string');

function isPlayer(p: unknown): p is SheetPlayer {
  // A saved null throws here, which loadGame reads as no saved game.
  const r = p as Record<string, unknown>;
  return Number.isSafeInteger(r.id) && (r.id as number) >= 0 && typeof r.name === 'string' && isValues(r.values);
}

/** Who holds what, as saved, for the players still in the game. */
function readHeld(text: string | null, ids: readonly number[]): Record<string, number> {
  try {
    const saved = JSON.parse(text ?? 'null') as object | null;
    return Object.fromEntries(
      Object.entries(saved ?? {}).filter((e): e is [string, number] => ids.includes(e[1] as number)),
    );
  } catch {
    return {};
  }
}

/** The saved game, if it's one this sheet could have written; a fresh one otherwise. */
function loadGame(storage: SafeStorage, key: string, seats: { min: number; max: number }, count: number): EndGame {
  try {
    const { players, started } = JSON.parse(storage.get(key) ?? 'null') as Record<string, unknown>;
    if (
      Array.isArray(players) &&
      players.length >= seats.min &&
      players.length <= seats.max &&
      players.every(isPlayer) &&
      new Set(players.map((p) => p.id)).size === players.length
    ) {
      const ids = players.map((p) => p.id);
      nextPlayerId = Math.max(nextPlayerId, ...ids.map((id) => id + 1));
      return {
        players: players.map(({ id, name, values }) => ({ id, name, values })),
        started: started !== false,
        held: readHeld(storage.get(`${key}:held`), ids),
      };
    }
  } catch {
    // Not a saved game's JSON, or none stored: start a fresh game.
  }
  return newGame(Math.min(seats.max, Math.max(seats.min, count)));
}

/**
 * A game scored on one sheet (EndPad, AzulPad): its players, their entries and who holds a held
 * card. Kept in storage, so it survives a reload, a back-swipe or a discarded tab.
 */
export function useEndGame(key: string, seats: { min: number; max: number }, startCount = 2) {
  const storage = useStorage();
  const [game, setGame] = useState(() => loadGame(storage, key, seats, startCount));
  const { players, started, held } = game;
  useEffect(() => {
    storage.set(key, JSON.stringify({ players, started }));
    storage.set(`${key}:held`, JSON.stringify(held));
  }, [storage, key, players, started, held]);

  const editPlayers = (edit: (players: SheetPlayer[]) => SheetPlayer[]) =>
    setGame((g) => {
      const next = edit(g.players);
      // A player taken out holds nothing, so a new one never inherits an id's points.
      const kept = Object.entries(g.held).filter(([, who]) => next.some((p) => p.id === who));
      return { ...g, players: next, held: Object.fromEntries(kept) };
    });
  const editAt = (at: number, edit: (player: SheetPlayer) => SheetPlayer) =>
    editPlayers((all) => all.map((p, i) => (i === at ? edit(p) : p)));

  return {
    players,
    started,
    held,
    start: () => setGame((g) => ({ ...g, started: true })),
    rename: (at: number, name: string) => editAt(at, (p) => ({ ...p, name })),
    add: () => editPlayers((all) => [...all, newPlayer(all.length + 1)]),
    remove: (at: number) => editPlayers((all) => all.filter((_, i) => i !== at)),
    enter: (at: number, id: string, text: string) => editAt(at, (p) => ({ ...p, values: { ...p.values, [id]: text } })),
    /** Gives a held card to a player, taking it from whoever had it, or puts it down. */
    hold: (at: number, id: string, has: boolean) =>
      setGame((g) => {
        const who = must(g.players[at]).id;
        const rest = Object.fromEntries(
          Object.entries(g.held).filter(([row, by]) => row !== id || (!has && by !== who)),
        );
        return { ...g, held: has ? { ...rest, [id]: who } : rest };
      }),
    /** Keeps the names, clears the scores and asks for the names again. */
    again: () => setGame((g) => ({ players: g.players.map((p) => ({ ...p, values: {} })), started: false, held: {} })),
  };
}
