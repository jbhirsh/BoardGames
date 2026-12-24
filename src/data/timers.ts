/**
 * Turn lengths for /timer/<slug>, only where publisher rules give seconds, with source; wrong
 * presets are worse than none. No entry, no Timer button (page takes 5s–10min). Taboo and Cranium
 * use their one-minute sand timers (owner's decision); Codenames' optional timer has no length.
 */
export interface TimerPreset {
  /** Turn length, in seconds. */
  seconds: number;
  /** A game of two teams, which its rulebook names: its timer has no Teams setting. */
  teams?: true;
  /** Its two teams' own names, where the rulebook gives them; else Team 1 and Team 2. */
  teamNames?: readonly [string, string];
  /** Where the length is stated, for whoever checks it. */
  source: string;
}

export const TIMER_PRESETS: Record<string, TimerPreset> = {
  'poetry-for-neanderthals': {
    seconds: 90,
    teams: true,
    teamNames: ['Team Glad', 'Team Mad'],
    source:
      'Poetry for Neanderthals instructions (Exploding Kittens, Jan 2024), page 1: "90-Second Sand Timer" in the parts list',
  },
  taboo: {
    seconds: 60,
    teams: true,
    source:
      'Taboo\'s sand timer is one minute; the owner\'s rulebook (page 2) says "until time runs out" without a length',
  },
  cranium: {
    seconds: 60,
    source:
      'Cranium\'s sand timer is one minute; the owner\'s rulebook (page 6) says "before time runs out" without a length',
  },
  mysterium: {
    seconds: 120,
    source:
      'Mysterium rulebook, page 7: "1 sand timer (2 minutes)", flipped by the ghost for the Vision interpretation step (page 9)',
  },
  'caroling-charades': {
    seconds: 60,
    teams: true,
    source: 'Caroling Charades rulebook, page 1: "start the timer (a minute works well)"',
  },
};

/** The preset for a game, or undefined when its rules give none. */
export function timerPreset(slug: string | undefined): TimerPreset | undefined {
  const name = String(slug);
  return Object.hasOwn(TIMER_PRESETS, name) ? TIMER_PRESETS[name] : undefined;
}
