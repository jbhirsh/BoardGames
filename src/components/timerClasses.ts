/** The table timer's and the first-player picker's big buttons (#422): the one shared button, 64px tall. */
export { heroQuietClass as timerQuietClass, heroMainClass as timerMainClass } from './formClasses';
/** The small round chip a timer's settings sit behind: 32px tall, a 44px tap area around it. */
export const iconChipClass =
  "relative inline-flex h-8 cursor-pointer items-center justify-center gap-2 rounded-full border border-border bg-bg2 px-2.5 text-[14px] font-semibold text-text2 after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
/**
 * A tool's panel: it takes what the screen leaves, but never less than 384px, so what it draws from its middle (the
 * potato's disc, the wheel, the team chips) is never cut off by the controls above it; a short screen scrolls instead.
 */
export const panelClass =
  'relative flex min-h-96 flex-1 flex-col overflow-hidden rounded-panel border border-border bg-surface p-4';
/** The three dropdown buttons and the two tabs: 36px tall, a 44px tap area around (5px out from inside the 1px border). */
export const dropdownClass =
  "relative inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-control border text-[14px] font-semibold after:absolute after:-inset-1.25 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
export const menuRowClass =
  'flex h-11 w-full cursor-pointer items-center justify-between rounded-lg px-1.5 text-[14px] text-text';
export const TEAM_COLOURS = ['bg-team-1', 'bg-team-2', 'bg-team-3', 'bg-team-4', 'bg-team-5', 'bg-team-6'] as const;

/** A team's name on the score pads, in the same order; AA text colours in both themes. */
export const TEAM_TEXT = [
  'text-team-text-1',
  'text-team-text-2',
  'text-team-text-3',
  'text-team-text-4',
  'text-team-text-5',
  'text-team-text-6',
] as const;
