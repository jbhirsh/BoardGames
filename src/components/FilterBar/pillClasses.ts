/**
 * Filter pills: white capsule on a hairline, blue tint when on, blue ring
 * when open. Smaller on phones.
 */
const pillBaseClass =
  'inline-flex h-8 cursor-pointer items-center gap-2 rounded-[20px] border px-2.75 text-[14px] whitespace-nowrap select-none [transition:border-color_0.18s,color_0.18s,box-shadow_0.18s] sm:h-8.5 sm:px-3.5 sm:text-[14px]';
const pillOnClass = 'border-blue-tint/40 bg-blue-bg font-medium text-blue';
const pillOpenClass = 'border-blue bg-surface font-normal text-dark';
const pillOffClass = 'border-border2 bg-surface font-normal text-text2 hover:border-border-hover hover:text-text';
const ringClass = 'shadow-[0_0_0_3px_var(--color-blue-bg2)]';
const shadowClass = 'shadow-(--shadow-sm)';

/** Nudges a pill label, a hair high, to the middle (Filters button needn't). */
export const pillNudgeClass = 'pt-0.75 sm:pt-0';

/** A pill's classes: `on` while its filter is set (with the `active` hook), `open` while its panel shows. */
export function pillClass(on: boolean, open: boolean): string {
  return `${pillBaseClass} ${on ? `active ${pillOnClass}` : open ? pillOpenClass : pillOffClass} ${open ? ringClass : shadowClass}`;
}
