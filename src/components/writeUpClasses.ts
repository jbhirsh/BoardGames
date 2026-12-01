import { quietClass } from './formClasses';
import { tapTargetClass } from './sharedClasses';

/**
 * The owner's Fill in box (FillInBox) and write-up sheet (WriteUpSheet),
 * warm rather than plain (#405): the box a soft blue panel under the owner's
 * pencil and bin, and the sheet that rises from the bottom on a phone and is
 * a centred dialog from `sm` up, under a pale blue header, its sections cards
 * on a darker ground, its header and footer still while they scroll.
 *
 * Each row's icon, text and button sit on one centre line; the footer's
 * buttons are 40px tall on every screen, Close, Remove section and the box's
 * button beside its text 32px, and on a phone each takes taps out to 44px
 * each way (tapTargetClass; a word-only button by its own padding). The
 * sheet's content shares its 20px edges. The blues behind text are opaque
 * tokens (--color-blue-panel), so every text pair here keeps AA in both
 * themes and e2e/theme.spec.ts can measure each.
 */

/** A button of the box or the sheet: centred text, the caller's height, 44px to tap on a phone. */
const buttonBaseClass = `inline-flex shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border text-[13px] leading-none font-semibold whitespace-nowrap [transition:background_0.15s,border-color_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue disabled:cursor-wait disabled:opacity-60 ${tapTargetClass}`;
const primaryLookClass = 'border-blue-fill bg-blue-fill text-on-fill hover:not-disabled:bg-blue-fill-hover';
/**
 * A button that is only its word, the word on the edge it sits at: 8px
 * either side, which a negative margin on that edge takes back, so it is
 * 44px wide or more to tap.
 */
const wordLookClass = 'border-transparent bg-transparent px-2 text-text2 hover:not-disabled:text-danger-fg';
/**
 * The box's soft blue panel, the published line's too: one opaque blue, so it
 * is the same on a card, an open row's grey and a line.
 */
const panelClass = 'rounded-xl border border-blue-tint/20 bg-blue-panel';

/**
 * The box: the panel, its row over a refusal. A container, so its row can
 * tell when it is too narrow (a phone, a narrow card) for the longest status,
 * "Writing a draft…", to fit in two lines beside the button.
 */
export const fillInBoxClass = `@container flex flex-col gap-3 p-3 ${panelClass}`;
/** Its one line, folded, once the write-up is published: the panel, compact, with no button. */
export const fillInFoldedClass = `flex min-h-11 items-center px-3 py-2 text-[12.5px] leading-5 text-text2 ${panelClass}`;
/**
 * The box's row: its icon, what it is and where it stands, and its button, on
 * one centre line; in a box under 400px wide, the button the row's width
 * under the rest, so the status is never squeezed past two lines.
 */
export const fillInRowClass = 'flex items-center gap-3 @max-[400px]:flex-wrap';
/** The row's icon: lines of text in a round chip. */
export const fillInIconClass =
  'flex size-9 shrink-0 items-center justify-center rounded-full border border-blue-tint/20 bg-surface text-blue [&_svg]:size-4';
/** What the row is and where it stands, one above the other. */
export const fillInTextClass = 'flex min-w-0 flex-1 flex-col gap-0.5';
/** The row's name. */
export const fillInNameClass = 'font-display text-[15px] leading-5 font-bold text-dark focus-visible:outline-none';
/** Where it stands. */
export const fillInStateClass = 'min-w-0 text-[13px] leading-5 text-text2';
/** Where it stands, when it waits on the owner. */
export const fillInWaitingClass = 'font-medium text-blue';
/**
 * The row's buttons, one or two: at the row's end beside the rest, or in a
 * narrow box (a phone, a narrow card) the row's width under it, each taking
 * its share.
 */
export const fillInActionsClass = 'flex shrink-0 items-center gap-2 @max-[400px]:w-full';
/** A row's button, the one the owner most likely wants (Fill in, or Draft now when it is the only one); as tall as the sheet's footer buttons. */
export const fillInButtonClass = `${buttonBaseClass} h-8 px-3.5 @max-[400px]:h-10 @max-[400px]:flex-1 ${primaryLookClass}`;
/** The row's other button, outlined (Draft now beside Fill in). */
export const fillInQuietButtonClass = `${buttonBaseClass} h-8 px-3.5 @max-[400px]:h-10 @max-[400px]:flex-1 ${quietClass}`;
/** What the last run came to, under where the row stands. */
export const fillInResultClass = 'min-w-0 text-[12.5px] leading-5 text-text2';

/** The tools line as a button, when no draft is waiting: the result's look, underlined, a 44px tap. */
export const fillInIdeasButtonClass = `w-fit cursor-pointer text-left text-[12.5px] leading-5 text-blue underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`;

/** The sheet itself, the screen's width on a phone; it doesn't scroll, its middle does. */
export const sheetClass =
  'relative flex max-h-[85dvh] w-full flex-col overflow-hidden rounded-t-panel border border-border bg-surface shadow-(--shadow-dialog) sm:max-w-140 sm:rounded-panel';
/** Its header, a pale blue band: the game's art, the title and the one Close. */
export const sheetHeadClass = 'flex items-center gap-3 border-b border-blue-tint/15 bg-blue-panel px-5 py-4';
/** The game's box art, on the art's matte. */
export const sheetArtClass =
  'size-12 shrink-0 rounded-lg border border-border bg-art-matte object-cover filter-(--art-dim)';
/** The title: the game's name under a small "Write-up". */
export const sheetTitleClass = 'mr-auto flex min-w-0 flex-col gap-0.5 font-display text-dark';
/** The title's "Write-up". */
export const sheetEyebrowClass = 'font-sans text-[11px] leading-4 font-semibold tracking-[1.5px] text-text2 uppercase';
/** The game's name, two lines at most. */
export const sheetNameClass = 'line-clamp-2 text-[18px] leading-6 font-bold';
/** The one Close. */
export const sheetCloseClass = `${buttonBaseClass} h-8 px-3.5 ${quietClass}`;
/** The sections, which scroll between the header and the footer. */
export const sheetBodyClass = 'flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto overscroll-contain px-5 pt-4 pb-5';
/** The line over the sections saying what the draft is. */
export const sheetIntroClass = 'text-[13px] leading-normal text-text2';
/** What a footer button started (a refusal, a new draft coming), between the sections and the footer. */
export const sheetNoticeClass = 'px-5 pt-3';
/** Its footer along the bottom edge, above the safe area, in reach of a thumb. */
export const sheetFootClass =
  'flex flex-wrap items-center gap-2 border-t border-border bg-bg2 px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]';
/** The footer's buttons, one height: Discard the quietest, Draft again outlined, Publish the one filled. */
export const footDiscardClass = `${buttonBaseClass} mr-auto -ml-2 h-10 ${wordLookClass}`;
export const footSecondaryClass = `${buttonBaseClass} h-10 px-4 ${quietClass}`;
export const footPrimaryClass = `${buttonBaseClass} h-10 px-6 shadow-(--shadow-phone-action) ${primaryLookClass}`;

/** One section, a card on a darker ground, its fields one above the other. */
export const sectionBoxClass = 'flex min-w-0 flex-col gap-2 rounded-xl border border-border bg-bg2 p-3.5';
/** A section's head: its number and name, and its Remove at the right edge, on one centre line. */
export const writeUpSectionHeadClass = 'flex min-h-8 items-center justify-between gap-3';
/** A section's name as it shows (its legend is the one a screen reader reads). */
export const writeUpSectionNameClass = 'flex items-center gap-2 text-[13px] leading-6 font-semibold text-text';
/** Its number, in a round badge. */
export const sectionNumberClass =
  'flex size-6 items-center justify-center rounded-full bg-blue-fill text-[12px] leading-none font-bold text-on-fill';
/** A field's label beside its count of characters, the count at the field's right edge. */
export const labelRowClass = 'flex items-baseline justify-between gap-2';
/** How many characters a field has of the most it takes. */
export const countClass = 'text-[11.5px] text-text3 tabular-nums';
/** A section's field, white on the section's darker ground (over fieldClass's own ground). */
export const sectionFieldClass = 'bg-surface!';
/** Remove section: only its word, at the section's right edge. */
export const removeSectionClass = `${buttonBaseClass} -mr-2 h-8 font-medium ${wordLookClass}`;
/** Add a section: a dashed outline the width of the sections. */
export const addSectionClass = `${buttonBaseClass} h-11 w-full border-dashed border-border2 bg-transparent text-text2 hover:not-disabled:border-blue-tint/40 hover:not-disabled:text-blue`;

/** The rulebook under review (RulebookReviewPanel): a card on the box's blue, the page to turn through beside what Claude checked. */
export const reviewPanelClass = 'flex flex-col gap-3 rounded-xl border border-border bg-surface p-3';
/** The page column: the picture over its arrows, narrower on a narrow box; 8px under the arrows keeps their 44px tap area clear of Approve and Turn down below. */
export const reviewPageColumnClass = 'flex w-28 shrink-0 flex-col items-center gap-1 self-start pb-2 @max-[400px]:w-24';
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
export const reviewPagerClass = 'flex items-center gap-1 text-[12px] text-text2';
/** An arrow: a small visible control, with a 44px tap area around it (the tap area is measured from inside its 1px border, so 12px out each way). */
export const reviewArrowClass =
  "relative inline-flex size-6 cursor-pointer items-center justify-center rounded-md border border-border bg-surface text-[15px] leading-none font-semibold text-text after:absolute after:-inset-3 after:content-[''] focus-visible:outline-2 focus-visible:outline-blue disabled:cursor-default disabled:opacity-40";
/** The page beside the checks: one row at every width. */
export const reviewRowClass = 'flex gap-3';
/** What Claude checked, one line each. */
export const reviewChecksClass = 'm-0 flex min-w-0 flex-1 list-none flex-col gap-1.5 p-0 text-[12.5px] leading-5';
/** A check that held. */
export const reviewOkClass = 'text-text2';
/** A check that didn't, or that the owner should read. */
export const reviewBadClass = 'font-medium text-danger-fg';
/** The panel's Approve, small (the tap area is the tap-target class's). */
export const reviewApproveClass = `${buttonBaseClass} h-8 px-3.5 @max-[400px]:flex-1 ${primaryLookClass}`;
/** The panel's Turn down, small. */
export const reviewTurnDownClass = `${buttonBaseClass} h-8 px-3.5 @max-[400px]:flex-1 ${quietClass}`;
/** The panel's two buttons. */
export const reviewActionsClass = 'flex flex-wrap items-center gap-2 @max-[400px]:[&>button]:flex-1';

/**
 * The sheet's "Ideas for tools" (ToolIdeas), under the sections: a heading
 * over a card for each idea, on the sections' ground, so the two read as one
 * list of things to look at; the idea's two buttons side by side at the
 * card's foot, Open in GitHub first.
 */
export const ideasClass = 'flex flex-col gap-3 border-t border-border pt-4';
/** The ideas' heading, with a line saying what the ideas are for. */
export const ideasHeadClass = 'font-display text-[15px] leading-5 font-bold text-dark focus-visible:outline-none';
/** The line under it. */
export const ideasIntroClass = 'text-[13px] leading-normal text-text2';
/** The list of cards. */
export const ideaListClass = 'm-0 flex list-none flex-col gap-3 p-0';
/** One idea: a card like a section's. */
export const ideaCardClass = 'min-w-0 rounded-xl border border-border bg-bg2 px-3.5';
/** A row's always-shown part: the name and pill over one line, as tall as a tap target. */
export const ideaRowClass = 'flex min-h-11 cursor-pointer flex-col justify-center gap-1 py-2.5 marker:content-none';
/** The name beside its pill. */
export const ideaRowHeadClass = 'flex flex-wrap items-center gap-x-2 gap-y-1';
/** What a row opens to: how, why and the buttons. */
export const ideaBodyClass = 'flex flex-col gap-2 pb-3.5';
/** An idea's name over whether the site could build it. */
export const ideaNameClass = 'font-display text-[15px] leading-5 font-bold text-text';
/** Whether it could be built, a small pill beside the name's line. */
export const ideaPossibleClass =
  'inline-flex w-fit items-center justify-center rounded-full border border-blue-tint/25 bg-blue-panel px-2.5 py-0.5 text-[12px] leading-5 font-semibold text-blue';
/** Suggest more, under the ideas: outlined, as tall as the other buttons. */
export const ideaMoreClass = `${buttonBaseClass} h-10 w-fit px-4 ${quietClass}`;
/** What it does, and the labelled facts under it. */
export const ideaTextClass = 'text-[13.5px] leading-normal text-text';
export const ideaFactClass = 'text-[13px] leading-normal text-text2';
export const ideaFactLabelClass = 'font-semibold text-text';
/** The card's buttons. */
export const ideaActionsClass = 'mt-1 flex flex-wrap items-center gap-2';
/** Open in GitHub: a link, as tall as the sheet's footer buttons, outlined. */
export const ideaOpenClass = `${buttonBaseClass} h-10 gap-1.5 px-4 ${quietClass}`;
/** Dismiss: only its word. */
export const ideaDismissClass = `${buttonBaseClass} -ml-1 h-10 ${wordLookClass}`;
