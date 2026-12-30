/** The shared looks of Pick for us's stages (RandomPicker). */

const focusRingClass = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';

const fortuneButtonClass = `flex h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-control text-[16px] font-semibold ${focusRingClass}`;
/** Deal again and Spin again, and a running spin's Stop. */
export const dealButtonClass = `${fortuneButtonClass} border border-field bg-surface text-text aria-disabled:cursor-not-allowed aria-disabled:opacity-[0.45] can-hover:hover:not-aria-disabled:bg-bg2 [&_svg]:size-5`;
/** View rules, and Spin. */
export const rulesButtonClass = `${fortuneButtonClass} bg-blue-fill text-on-fill can-hover:hover:bg-blue-fill-hover`;

/** The column both stages sit in, in the middle of a screen taller than it. */
export const fortuneColumnClass =
  'relative m-auto flex w-full max-w-100.5 flex-col px-4 pt-[max(8px,env(safe-area-inset-top))] pb-[max(16px,env(safe-area-inset-bottom))]';
