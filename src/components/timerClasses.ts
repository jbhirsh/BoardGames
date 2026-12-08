/** Class strings the table timer and the first-player picker share (#422). */
const timerButtonClass =
  'inline-flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-xl px-2 text-[14px] font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-50';
export const timerQuietClass = `${timerButtonClass} border border-border2 bg-surface text-text`;
export const timerMainClass = `${timerButtonClass} border border-blue-fill bg-blue-fill text-on-fill`;
/** The small round chip a timer's settings sit behind: 32px tall, a 44px tap area around it. */
export const iconChipClass =
  "relative inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-border bg-bg2 px-2.5 text-[14px] font-semibold text-text2 after:absolute after:-inset-1.5 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
export const panelClass =
  'relative flex flex-1 flex-col overflow-hidden rounded-panel border border-border bg-surface p-4';
/** The three dropdown buttons and the two tabs: 36px tall, a 44px tap area around. */
export const dropdownClass =
  "relative inline-flex h-9 w-full cursor-pointer items-center justify-center rounded-control border pt-[1.5px] text-[14px] font-semibold after:absolute after:-inset-1 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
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
