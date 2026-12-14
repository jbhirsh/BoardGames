import { quietClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';

/**
 * The owner's write-up sheet (WriteUpSheet), warm rather than plain (#405):
 * the sheet that rises from the bottom on a phone and is
 * a centred dialog from `sm` up, under a pale blue header, its sections cards
 * on a darker ground, its header and footer still while they scroll.
 *
 * Each row's icon, text and button sit on one centre line; the footer's
 * buttons are 40px tall on every screen, Close and Remove section
 * 32px, and on a phone each takes taps out to 44px
 * each way (tapTargetClass; a word-only button by its own padding). The
 * sheet's content shares its 20px edges. The blues behind text are opaque
 * tokens (--color-blue-panel), so every text pair here keeps AA in both
 * themes and e2e/theme.spec.ts can measure each.
 */

/** A button of the box or the sheet: centred text, the caller's height, 44px to tap on a phone. */
const buttonBaseClass = `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-[14px] leading-none font-semibold whitespace-nowrap [transition:background_0.15s,border-color_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60 ${tapTargetClass}`;
const primaryLookClass = 'border-blue-fill bg-blue-fill text-on-fill hover:not-disabled:bg-blue-fill-hover';
/** Its header, a pale blue band: the game's art, the title, the Preview button and the ✕. */
export const sheetHeadClass = 'flex items-center gap-3 border-b border-blue-tint/15 bg-blue-panel px-5 py-4';
/** The game's box art, on the art's matte. */
export const sheetArtClass =
  'size-12 shrink-0 rounded-lg border border-border bg-art-matte object-cover filter-(--art-dim)';
/** The title: the game's name under a small "Write-up". */
export const sheetTitleClass = 'mr-auto flex min-w-0 flex-col gap-0.5 text-dark';
/** The title's "Write-up". */
export const sheetEyebrowClass = 'font-sans text-[12px] leading-4 font-semibold tracking-[1.5px] text-text2 uppercase';
/** The game's name, two lines at most. */
export const sheetNameClass = 'line-clamp-2 text-[22px] leading-6 font-bold';
/** Preview, beside the header's ✕. */
export const sheetCloseClass = `${buttonBaseClass} h-8 px-3.5 ${quietClass}`;
/** The sections, which scroll between the header and the footer. */
export const sheetBodyClass = 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-5';
/** The line over the sections saying what the draft is. */
export const sheetIntroClass = 'text-[14px] leading-normal text-text2';
/** What a footer button started (a refusal, a new draft coming), between the sections and the footer. */
export const sheetNoticeClass = 'px-5 pt-3';
/** Its footer along the bottom edge, above the safe area, in reach of a thumb. */
export const sheetFootClass =
  'flex flex-wrap items-center gap-2 border-t border-border bg-bg2 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]';
/** The footer's buttons, one height: Draft again outlined, Publish the one filled. */
export const footSecondaryClass = `${buttonBaseClass} h-10 px-4 ${quietClass}`;
export const footPrimaryClass = `${buttonBaseClass} h-10 px-4 shadow-(--shadow-phone-action) ${primaryLookClass}`;

/** One section, a card on a darker ground, its fields one above the other. */
export const sectionBoxClass = 'flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-bg2 p-3.5';
/** A section's head: its number and name, and its Remove at the right edge, on one centre line. */
export const writeUpSectionHeadClass = 'flex min-h-8 items-center justify-between gap-3';
/** A section's name as it shows (its legend is the one a screen reader reads). */
export const writeUpSectionNameClass = 'flex items-center gap-2 text-[14px] leading-6 font-semibold text-text';
/** Its number, in a round badge. */
export const sectionNumberClass =
  'flex size-6 items-center justify-center rounded-full bg-blue-fill text-[12px] leading-none font-bold text-on-fill';
/** A field's label beside its count of characters, the count at the field's right edge. */
export const labelRowClass = 'flex items-baseline justify-between gap-2';
/** How many characters a field has of the most it takes. */
export const countClass = 'text-[12px] text-text3 tabular-nums';
/** A section's field, white on the section's darker ground (over fieldClass's own ground). */
export const sectionFieldClass = 'bg-surface!';
/** Add a section: a dashed outline the width of the sections. */
export const addSectionClass = `${buttonBaseClass} h-11 w-full border-dashed border-border2 bg-transparent text-text2 hover:not-disabled:border-blue-tint/40 hover:not-disabled:text-blue`;

/** The rulebook under review (RulebookReviewPanel): a card on the box's blue, the page to turn through beside what Claude checked. */
export const reviewPanelClass = 'flex flex-col gap-3';
/** The page column: the picture over its arrows, narrower on a narrow box; 8px under the arrows keeps their 44px tap area clear of Approve and Turn down below. */
export const reviewPageColumnClass =
  'flex w-40 shrink-0 flex-col items-center rounded-xl border border-border px-2.5 pt-2.5 @max-[400px]:w-36';
/** The page being looked at, on the matte box art sits on, at its own proportions. */
export const reviewPageFrameClass =
  'relative w-full overflow-hidden rounded-lg border border-border bg-art-matte filter-(--art-dim)';
export const reviewPageClass = 'block w-full object-contain';
/** The page and the Open the PDF corner over it: the frame clips the picture, so the link sits beside it in this wrapper (its 44px tap area would be clipped inside). */
export const reviewPageWrapClass = 'relative w-full';
/** Open the PDF: a small ↗ in the page's top right corner, with a 44px tap area around it (12px out each way from its 20px box). */
export const reviewOpenClass =
  "absolute top-1 right-1 flex size-5 items-center justify-center rounded-md bg-black/55 text-[12px] leading-none font-bold text-on-fill no-underline after:absolute after:-inset-3 after:content-[''] hover:bg-black/75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue";
/** The arrows and the page's number, under the picture. */
export const reviewPagerClass = 'my-3 flex items-center gap-2 text-[14px] text-text2';
/** An arrow: a small visible control, with a 44px tap area around it (the tap area is measured from inside its 1px border, so 8px out each way). */
export const reviewArrowClass =
  "relative inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-[22px] leading-none font-semibold text-text after:absolute after:-inset-2 after:content-[''] focus-visible:outline-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40";
/** The page beside the checks: one row at every width. */
export const reviewRowClass = 'flex items-stretch gap-3';
/** What Claude checked, one line each. */
export const reviewChecksClass =
  'm-0 flex min-w-0 flex-1 list-none flex-col justify-between gap-2 rounded-xl border border-border p-3 text-[14px] leading-normal';
/** A check that held. */
export const reviewOkClass = 'flex items-start gap-3 text-text';
/** A check that didn't, or that the owner should read. */
export const reviewBadClass = 'flex items-start gap-3 font-medium text-danger-fg';
/** The panel's Approve, small (the tap area is the tap-target class's). */
export const reviewApproveClass = `${buttonBaseClass} h-11 px-3.5 text-[16px] ${primaryLookClass}`;
/** The panel's Turn down, small. */
export const reviewTurnDownClass = `${buttonBaseClass} h-11 px-3.5 text-[16px] ${quietClass}`;
/** The panel's two buttons. */
export const reviewActionsClass = 'grid grid-cols-2 gap-3';

/**
 * The "Ideas for tools" sheet's list (ToolIdeas), opened from its row of the
 * edit sheet: a card for each idea under the sheet's own title (the section's
 * heading is for screen readers only); each card has a ✕ (Dismiss) at its top
 * right and Open in GitHub as the whole width of its foot.
 */
export const ideasClass = 'flex flex-col gap-3';
/** The ideas' heading, read by screen readers only, as the sheet's title shows it. */
export const ideasHeadClass = 'sr-only';
/** The line under it. */
export const ideasIntroClass = 'text-[14px] leading-normal text-text';
/** The list of cards. */
export const ideaListClass = 'm-0 flex list-none flex-col gap-3 p-0';
/** One idea: a card like a section's. */
export const ideaCardClass = 'relative min-w-0 rounded-xl border border-border bg-bg2 px-3.5';
/** A row's always-shown part: the name over one line, as tall as a tap target. */
export const ideaRowClass =
  'flex min-h-11 cursor-pointer flex-col justify-center gap-1 py-2.5 pr-9 marker:content-none';
/** What a row opens to: how, why and the buttons. */
export const ideaBodyClass = 'flex flex-col gap-2 pb-3.5';
/** An idea's name. */
export const ideaNameClass = 'text-[14px] leading-5 font-bold text-text';
/** Suggest more, under the ideas: outlined, full width, as tall as the other buttons. */
export const ideaMoreClass = `${buttonBaseClass} h-10 w-full px-4 ${quietClass}`;
/** What it does, and the labelled facts under it. */
export const ideaTextClass = 'text-[14px] leading-normal text-text';
export const ideaFactClass = 'text-[14px] leading-normal text-text';
export const ideaFactLabelClass = 'font-bold text-text';
/** Open in GitHub: a link the card's whole width, as tall as the sheet's footer buttons, outlined. */
export const ideaOpenClass = `${buttonBaseClass} mt-1 h-10 w-full gap-1.5 px-4 ${quietClass}`;
/** The card's ✕ (Dismiss), in its top right corner. */
export const ideaDismissClass = 'absolute top-2 right-2 flex';
