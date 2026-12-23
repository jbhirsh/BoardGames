/**
 * The turn lengths a game's own rules give, for the table timer at
 * /timer/<slug>. A game is listed only when its publisher's rules state the
 * length in seconds, with the source beside it: a wrong preset is worse than
 * none, and a game without one has no Timer button (the page itself still
 * takes any length from 5 seconds to 10 minutes).
 *   - Taboo and Cranium come with a one-minute sand timer that the owner's
 *     rulebooks don't give in numbers, so theirs is the box's standard one
 *     minute (the owner's decision). Codenames' timer is optional and has no
 *     length anywhere, so it has none.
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
