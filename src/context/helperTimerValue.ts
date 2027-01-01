import { createContext, use, type ComponentType } from 'react';
import type { useTableTimer } from '../hooks/useTableTimer';

/** Whose turn a team score pad says it is (from 1), and the names typed into it. */
export interface PadTurn {
  team: number;
  names: readonly string[];
}

/** The Rule Helper's one countdown (#912): the Timer tab, a rule's timer and a team calculator show it. */
export interface HelperTimerValue {
  timer: ReturnType<typeof useTableTimer>;
  /** The time left, as the dial and the tab's label show it. */
  time: string;
  /** The turn length the setup card gives. */
  seconds: number;
  teams: {
    team: number;
    count: number;
    names: readonly string[] | undefined;
    onTeams: ((teams: number) => void) | undefined;
    next: (() => void) | undefined;
  };
  /** A score pad with a game in progress names whose turn it is; null hands the teams back. */
  follow: (turn: PadTurn | null) => void;
  /** Starts, pauses or resumes. */
  toggle: () => void;
  openTab: () => void;
  // How a rule's timer words are found and drawn. LineText gets these from here, as it is in
  // the home page's first download and the timer isn't.
  mark: (words: string, seen: { done?: boolean }) => string;
  Word: ComponentType<{ words: string; open: boolean; onToggle: () => void }>;
  Inline: ComponentType;
}

/** Null where there is no turn length, or outside the Rule Helper. */
export const HelperTimerContext = createContext<HelperTimerValue | null>(null);
export const useHelperTimer = () => use(HelperTimerContext);

/** A rule's row, which holds its timer's open state so it spans the whole row. */
export const TimerRowContext = createContext<{ open: boolean; toggle: () => void } | null>(null);
