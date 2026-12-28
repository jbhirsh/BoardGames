import { tapTargetClass } from './sharedClasses';

/**
 * The wishlist's forms (Suggest a game, owner add and edit). Labels sit beside fields, stacked on
 * phones, over one action row. Also the owner's small buttons and muted lines.
 */

/**
 * Two columns, one on phones, where labels sit 6px above their field and 16px below the previous,
 * reading as theirs.
 */
export const fieldsClass =
  'grid max-w-130 grid-cols-[1fr] items-center gap-x-4 gap-y-2 sm:grid-cols-[max-content_1fr] sm:gap-y-3 max-sm:[&>label:not(:first-child)]:mt-2';
/** A field's label. */
export const fieldLabelClass = 'text-[12px] font-medium text-text2';
/** "(optional)" after a label. */
export const optionalClass = 'font-normal text-text3';
/**
 * A text field, 16px so iOS doesn't zoom it. Its height is the caller's: h-11 for a form line,
 * h-auto and py-2 for a text area. The queue's name field drops to h-8.5 from 769px.
 */
export const fieldClass =
  'min-w-0 rounded-lg border border-field bg-bg px-3 text-[16px] text-text placeholder:text-text3 placeholder:opacity-100 focus:border-blue focus:shadow-[0_0_0_3px_var(--color-blue-bg2)] focus:outline-none';
/** The row of actions under a form's fields. */
export const formActionsClass = 'mt-4 flex flex-wrap items-center gap-3';
/** A form's submit button, which waits (dimmed) while sending. */
export const submitClass = `h-8.5 cursor-pointer rounded-lg border border-blue-fill bg-blue-fill px-4 text-[14px] font-semibold text-on-fill [transition:background_0.15s] hover:not-disabled:bg-blue-fill-hover disabled:cursor-wait disabled:opacity-60 ${tapTargetClass}`;
/** What a form says after a submit. */
export const formStatusClass = 'text-[12px] text-text2';

// 30px tall, but Look up is 44px on a phone and 34px from 769px. Each takes 44px taps on a phone.
const adminButtonBaseClass = `cursor-pointer rounded-lg border px-3 text-[12px] font-semibold [transition:background_0.15s,border-color_0.15s,color_0.15s] disabled:cursor-wait disabled:opacity-60 ${tapTargetClass}`;
/** A quiet button's look: outlined, blue on hover. */
export const quietClass =
  'border-border2 bg-surface text-text2 hover:not-disabled:border-blue-tint/40 hover:not-disabled:text-blue';
/** The owner's buttons: Approve and Save filled, the rest quiet. */
export const adminButtonClass = `${adminButtonBaseClass} h-7.5 border-blue-fill bg-blue-fill text-on-fill`;
export const adminGhostClass = `${adminButtonBaseClass} h-7.5 ${quietClass}`;
/** A queued suggestion's Look up, as tall as the name field beside it. */
export const adminLookUpClass = `${adminButtonBaseClass} h-11 sm:h-8.5 ${quietClass}`;
/** A row of the owner's buttons. */
export const adminActionsClass = 'flex flex-wrap items-center gap-2';
/** A quiet line or aside in the owner's tools. */
export const adminMutedClass = 'text-[12px] text-text2';
/** What went wrong, under the owner's form or row. */
export const adminErrorClass = 'mt-2 text-[14px] text-error-fg';
/** A heading inside the owner's tools. */
export const adminSubtitleClass = 'mt-4 mb-3 text-[12px] font-semibold tracking-[2px] text-text3 uppercase';

// The one big button (sheets, timer, picker, pads): shared shape, main or quiet tone, none lesser. Only height differs:
// 44px (`h-11`) or 64px (`h-16`, timer).
const buttonBase = `cursor-pointer rounded-xl border px-4 text-[16px] font-semibold [transition:background_0.15s,border-color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60`;
const buttonQuietTone = `border-border2 bg-surface text-text2 can-hover:hover:not-disabled:bg-bg2`;
const buttonMainTone = `border-blue-fill bg-blue-fill text-on-fill can-hover:hover:not-disabled:bg-blue-fill-hover`;
// A sheet's: 32px with a 44px tap area, the width of its row (equal halves in a row of two).
export const sheetButtonBase = `min-h-8 w-full ${buttonBase} ${tapTargetClass}`;
export const sheetQuietClass = `${sheetButtonBase} ${buttonQuietTone}`;
export const sheetMainClass = `${sheetButtonBase} ${buttonMainTone}`;
// The timer's hero action: the same button at 64px, which doesn't shrink in a flex panel.
const heroButtonBase = `inline-flex h-16 w-full shrink-0 items-center justify-center gap-2 ${buttonBase}`;
export const heroQuietClass = `${heroButtonBase} ${buttonQuietTone}`;
export const heroMainClass = `${heroButtonBase} ${buttonMainTone}`;
// Wheel's after-pick pair: 32px, 48px taps, letting result and wheel lead.
const compactButton = `relative inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full border px-5 text-[14px] font-semibold [transition:background_0.15s,border-color_0.15s] after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60`;
export const compactQuietClass = `${compactButton} ${buttonQuietTone}`;
export const compactMainClass = `${compactButton} ${buttonMainTone}`;
// A score pad's Next, at the end of its row and on a phone the form's whole width.
export const padNextClass = `h-11 self-end max-sm:w-full ${buttonBase} ${buttonMainTone}`;
/** A sheet's field: 44px tall, as the buttons under it. */
export const sheetFieldClass = `${fieldClass} h-11`;
