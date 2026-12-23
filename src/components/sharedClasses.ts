import type { CSSProperties } from 'react';
/**
 * Class lists more than one component wears: a look that recurs, kept in one
 * place so it can't drift. Each is a complete set of utilities; a component
 * adds only what's its own (a size, a margin), never a class one of these
 * already sets.
 */

/**
 * A 44px touch target that costs no room, on a phone: the control keeps its
 * size and takes taps out to 44px each way through an invisible ::after
 * centred on it (no further where it's already bigger), so a fingertip that
 * lands beside a 32px button still presses it. A text field can't carry
 * one: the search keeps its 36px, the height of iOS's own search field.
 * e2e/phone.spec.ts probes the controls for it.
 */
export const tapTargetClass =
  "max-sm:relative max-sm:after:absolute max-sm:after:inset-[min(0px,calc(50%-22px))] max-sm:after:content-['']";

/**
 * tapTargetClass for a control with a 1px border: an absolutely placed
 * ::after starts at the padding edge, inside the border, so without this it
 * reaches 2px short of 44px (42px around a 36px pill). A margin of -1px on
 * the ::after takes it out to the border's own edge.
 */
export const tapTargetBorderedClass = `${tapTargetClass} max-sm:after:-m-px`;

/**
 * The strong blue button (Pick for us, Suggest a game, the not-found page's
 * way home), which lifts a pixel under a mouse. Its size is the caller's:
 * pickHeaderClass on a section's heading, phoneActionClass in the phone's bar.
 */
export const pickButtonClass =
  'inline-flex shrink-0 cursor-pointer items-center bg-blue-fill font-semibold whitespace-nowrap text-on-fill [transition:background_0.15s,transform_0.15s,opacity_0.15s] disabled:cursor-not-allowed disabled:opacity-[0.45] can-hover:hover:not-disabled:transform-[translateY(-1px)] can-hover:hover:not-disabled:bg-blue-fill-hover';
/** The blue button's size on a section's heading line. */
export const pickHeaderClass = 'h-8.5 gap-2 rounded-control px-3.5 text-[14px]';
/**
 * The blue button's size in the middle of the phone's bar, where a thumb
 * rests; on the narrowest phones it drops its icon.
 */
export const phoneActionClass =
  'h-12 w-40 justify-center gap-2 rounded-[14px] px-5 text-[14px] shadow-(--shadow-phone-action) max-xs:w-36 max-xs:px-3.5 max-xs:[&_svg]:hidden';

/**
 * A phone heading's quiet icon button (ViewFlip, the wishlist's Share):
 * 34px, taps reaching 44px, the glyph alone until a copy says "Copied"
 * beside its tick.
 */
export const iconButtonClass = `inline-flex h-8.5 min-w-8.5 cursor-pointer items-center justify-center gap-1 rounded-xl px-2.5 text-[14px] font-semibold text-text2 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue [&_svg]:size-5 ${tapTargetClass}`;

/** A section's heading line: the title and its count, then its controls at the end. */
export const sectionHeadClass = 'sec-hd mb-4 flex flex-wrap items-center justify-end gap-3 sm:mb-7 sm:gap-4';
/** The title and count at the start of a section's heading line, centred on each other. */
export const sectionNameClass = 'mr-auto flex min-w-0 items-center gap-3';
/** A section's title, nudged up 1px from sm: so the weight of its lowercase letters, not its ascenders, sits on the buttons' centre line. */
export const sectionTitleClass =
  'text-[22px] leading-[1.15] font-bold tracking-[-0.5px] text-dark sm:translate-y-[-1.5px] sm:text-[30px]';
/** How many games a section holds, beside its title. */
export const sectionCountClass = 'text-[12px] tracking-[1.5px] whitespace-nowrap text-text3 uppercase';
/** The switches at the end of a section's heading line. */
export const sectionSwitchClass = '-mr-2.5 flex items-center gap-1 sm:mr-0 sm:gap-3';

/**
 * A group's heading over its cards (a sort's group, Coming Soon), ruled off
 * to the right; with the `group-hd` hook the tests find.
 */
export const groupHeadingClass =
  "group-hd mt-3 flex items-center gap-4 pt-5 pb-3 text-[12px] font-semibold tracking-[2px] text-text3 uppercase after:h-px after:flex-1 after:bg-border after:content-[''] first:mt-0 first:pt-1";

/** The cards' grid: as many 258px columns as fit, stretched to the row. */
export const cardGridClass = '-mt-4 grid grid-cols-[repeat(auto-fill,minmax(258px,1fr))] gap-x-4 gap-y-0';

/**
 * The small pills that filter or list (keywords, the add-ons tag, the award
 * count, a row's duration) answer to an area 3px taller and 2px wider than
 * they look, at every width (WCAG 2.5.8's 24px), as far as the gap between
 * rows allows; on a phone, 44px each way, however small the pill is drawn.
 */
export const pillTapClass =
  "relative after:absolute after:-inset-x-0.5 after:-inset-y-0.75 after:content-[''] max-sm:after:inset-x-[min(-2px,calc(50%-22px))] max-sm:after:inset-y-[min(-12px,calc(50%-22px))]";

/** pillTapClass for a pill with a 1px border, whose ::after starts inside it (see tapTargetBorderedClass). */
export const pillTapBorderedClass = `${pillTapClass} max-sm:after:-m-px`;

/**
 * A pill's shape, shared by the keyword pills and the award pills so they
 * stand the same size side by side: the radius, border, padding and line
 * height. Text size is the caller's (11.5px on a card, 11px in a list row).
 */
export const pillShapeClass = 'rounded-md border px-2 py-0.75 leading-4';

/** A header's players or time, beside its icon: plain text, as on a row (only keywords are tags). */
export const headerFactClass = `cmeta inline-flex items-center gap-1 text-[12px] text-text2 [&_svg]:shrink-0`;

/** Players, time or difficulty beside its icon, on a card or an add-on's row. */
export const metaClass = 'cmeta flex items-center gap-1 text-[12px] text-text3 [&_svg]:shrink-0';

/** A choice chip (a player count, a version, a ticket's Made): 32px, grey, blue when its `aria-pressed` is true, with a 44px tap area. */
export const choiceChipClass = `relative grid h-8 min-w-0 cursor-pointer place-items-center rounded-control bg-bg3 px-3 text-[14px] font-semibold text-text [transition:background_0.15s,color_0.15s] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue aria-pressed:bg-blue-fill aria-pressed:text-on-fill can-hover:hover:bg-blue-bg2 can-hover:hover:aria-pressed:bg-blue-fill ${tapTargetClass}`;
/**
 * A card in the grid (a collection game's, a wishlist entry's). It spans its
 * four rows of the grid and shares them with the cards beside it (subgrid), so
 * heads, descriptions and footers line up across a row whatever wraps inside
 * them; the last row is the add-ons panel under the footer's button, empty
 * until a card opens it. It lifts under a mouse, and while keyboard focus is
 * inside it (:has(:focus-visible) rather than :focus-within, which a tap on
 * a card's button would also match). No scale(): it resampled the card's
 * text and left it soft. A cover's jump rings it (jump-arrive).
 */
export const cardClass =
  'group/card row-span-4 mt-4 grid scroll-mt-[calc(var(--thead-top,91px)+16px)] grid-cols-[minmax(0,1fr)] grid-rows-subgrid gap-y-0 overflow-hidden rounded-panel border border-border bg-surface shadow-(--shadow-sm) [transition:transform_0.25s_cubic-bezier(0.16,1,0.3,1),box-shadow_0.25s_cubic-bezier(0.16,1,0.3,1),border-color_0.2s] has-focus-visible:transform-[translateY(-3px)] has-focus-visible:border-border-hover has-focus-visible:shadow-(--shadow-lg) has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-blue can-hover:hover:transform-[translateY(-3px)] can-hover:hover:border-border-hover can-hover:hover:shadow-(--shadow-lg) [&.jump-arrive]:animate-card-arrive';
/**
 * A card's head: the name, meta and tags, the box art in its corner (with
 * the award pill on it, stickerClass). --corner-art sizes the art, and
 * --corner-clear is the text's right padding that keeps clear of it: the art
 * sits 14px in from the edge and the text 18px, so the art plus 10px leaves
 * 14px between them.
 */
export const cardHeadClass =
  'card-head relative row-1 border-b border-border px-4.5 pt-4 pb-3 [--corner-art:80px] [--corner-clear:calc(var(--corner-art)+10px)] min-[521px]:max-[700px]:px-3.5 min-[521px]:max-[700px]:[--corner-art:72px]';
/** The box art in a card's corner, its edge tinting blue while the card lifts. */
export const cornerArtClass =
  'card-corner-img size-(--corner-art) shrink-0 rounded-[14px] border border-border bg-art-matte object-contain shadow-(--shadow-sm) filter-(--art-dim) group-has-focus-visible/card:border-blue-tint/25 can-hover:group-hover/card:border-blue-tint/25';
/**
 * A card's name. No transition: the card steps its size down to fit (CollectionCard), measuring right after each
 * change, and under reduced motion (a global 0.01ms transition on every property) a measure sees the size from
 * before the change, so the fit undid itself on every pass and the name flickered between sizes.
 */
export const cardNameClass = 'card-name text-[16px] leading-[1.2] font-bold text-dark transition-none';
/** A card's players, time and difficulty. */
export const cardMetaClass = 'my-auto flex flex-wrap gap-x-3 gap-y-1 min-[521px]:max-[700px]:gap-x-2';
/** A card's tags, under its meta (pt-2 and the corner's clearance on a card; mb-3.5 in an open line). */
export const tagsClass = 'card-kw flex flex-wrap items-start gap-1';
/** A card's body: its description, and what More opens. */
/** The row of a card's actions under its description, at the right; shared by the collection's card and the wishlist's. */
export const cardActionsClass = 'relative z-10 flex items-center justify-end gap-2';

/**
 * The layout of a card's head, shared by the collection's card and the wishlist's so they cannot drift: at every width
 * the art leads on the left, with the name, meta and keywords in the column right of it.
 */
export const cardHeadLayoutClass =
  'group/head grid grid-cols-[var(--corner-art)_minmax(0,1fr)] grid-rows-[auto_1fr] gap-x-3';
export const cardTitleLayoutClass = 'col-start-2 row-start-1';
export const cardInfoLayoutClass = 'col-start-2 row-start-2 flex min-w-0 flex-col justify-between self-stretch';
export const cardArtLayoutClass = 'group/art relative col-start-1 row-span-2 row-start-1 w-(--corner-art) self-start';
/** The award trophy, on the art's top-left corner. */
export const cardAwardCornerClass = 'absolute -top-2 -left-1.5 z-20 rounded-full bg-surface empty:hidden';

export const cardBodyClass = 'row-2 px-4.5 pt-3 pb-2';
/** A card's description. */
export const cardDescClass = 'card-desc text-[14px] leading-[1.56] text-text2';
/** The More or Less link that closes a card's description. */
export const cardMoreClass =
  'inline cursor-pointer font-semibold whitespace-nowrap text-blue hover:underline focus-visible:rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue';
/** Who suggested a wishlist entry (mt-2 on a card, mb-2.5 in an open line). */
export const creditClass = 'card-credit text-[12px] text-text3';
/**
 * A footer action's size and shape: Rules, Score, the word checker and a
 * collection card's add-ons button, one height and radius (44px taps on a
 * phone). Each adds its colours.
 */
export const actionButtonClass = `inline-flex h-8 shrink-0 items-center justify-center gap-1 rounded-lg border px-2.5 py-1.5 text-[12px] whitespace-nowrap [transition:background_0.15s,color_0.15s,border-color_0.15s,transform_0.12s] hover:shadow-(--shadow-md) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue ${tapTargetClass}`;
/** The foot of an open list row or phone line: its actions, ruled off on the right. */
export const rowFootClass =
  'row-expand-foot relative z-1 mt-1 flex items-center justify-end gap-2 border-t border-border px-1 pt-3 pb-1';

/** A section of an open card, row or line: a heading over its paragraph. */
export const detailSectionClass = 'detail-section mb-4.5';
/** A detail section's heading. */
export const detailHeadingClass = 'mb-2 text-[14px] font-bold tracking-[-0.2px] text-dark';
/** A detail section's heading in an add-on's More, a size down. */
export const smallDetailHeadingClass = 'mb-0.75 text-[12px] font-bold tracking-[-0.2px] text-dark';
/** A detail section's paragraph. */
export const detailTextClass = 'text-[14px] leading-[1.62] text-text2';
/** A detail section's paragraph in an add-on's More, a size down. */
export const smallDetailTextClass = 'text-[14px] leading-[1.6] text-text2';

/** The rounded panel of a phone's list, unclipped, for a poll's: a row's who-voted bubble may reach past it. */
export const openLinesClass = 'lines rounded-panel border border-border bg-surface shadow-(--shadow-sm)';
/** A phone's list (PhoneListView, the wishlist's): a line a game, in one rounded panel. */
export const linesClass = `${openLinesClass} overflow-hidden`;

/** A wishlist group (and its heading), spaced from the one before it. */
export const wishGroupClass = '[&+&]:mt-3';

/** An add-on's kind (expansion, extension, version) beside its name, on its row or its rulebook's tab. */
export const kindChipClass =
  'rounded-[5px] px-1.5 py-0.5 text-[12px] leading-[1.3] font-bold tracking-[0.6px] whitespace-nowrap uppercase';
/** A kind chip's colours: an expansion's amber, an extension's green, a version's blue. */
export const kindClasses: Readonly<Record<string, string>> = {
  expansion: 'bg-expansion-tint/12 text-expansion-fg',
  extension: 'bg-extension-tint/12 text-extension-fg',
  version: 'bg-blue-tint/10 text-version-fg',
};

/**
 * A page of its own (a game's rules, a score pad, sign-in): one 960px
 * column, whose side padding follows the gutter on a phone but stops at
 * 24px, as a 48px gutter would eat content width for nothing in a column
 * this narrow.
 */
export const pageClass = 'rules-page mx-auto max-w-240 px-[min(var(--spacing-gutter),24px)] pt-8 pb-16';
/** A page's header, under the Back link its frame draws (PageFrame): the title and what sits beside it. */
export const pageHeaderClass = 'rules-header mb-8';
/** The same header with less room under it, where a card follows that belongs to it (the setup card). */
export const pageHeaderTightClass = 'rules-header mb-4';
/**
 * A page's title, beside the box art: it wraps at every width, so a long
 * name is never cut short.
 */
export const pageTitleClass =
  'rules-game-name mb-2 text-[22px] leading-[1.2] font-bold text-dark sm:mb-1 sm:text-[30px]';
/** The line under a page's title. */
export const pageDescClass = 'rules-game-desc text-[14px] leading-normal text-text2';
/**
 * A button beside a page's title (the rules assistant, the score pad, the
 * word checker): its colours are the caller's (headerButtonLiveClass, or a
 * loading page's grey). On a phone two share a row where they fit, else each
 * takes the row, a label never wrapping inside its button.
 */
export const headerButtonClass = `rules-chat-toggle inline-flex shrink-0 items-center gap-2 rounded-control border py-2.5 text-[14px] leading-4 font-semibold [transition:background_0.15s,border-color_0.15s] max-sm:flex-[1_1_calc(50%-7px)] max-sm:justify-center max-sm:px-3 max-sm:whitespace-nowrap sm:max-2xl:px-3 2xl:px-5 ${tapTargetClass}`;
/**
 * The box of a game page's header buttons: two sit side by side, top-aligned
 * with the art and title; three or more make a centred two-column block, the
 * last (the AI assistant) alone across a row when the count is odd.
 */
export const headerActionsClass = (count: number) =>
  `w-full gap-2 *:justify-center sm:w-auto ${
    count > 2 ? `grid grid-cols-2 sm:self-center ${count % 2 === 1 ? '*:last:col-span-2' : ''}` : 'flex sm:self-start'
  } ${count > 2 ? 'sm:max-2xl:w-auto sm:max-2xl:min-w-80 sm:max-2xl:flex-[1_1_20rem] sm:max-2xl:*:whitespace-nowrap' : ''}`;
/** A header button's blue. */
export const headerButtonLiveClass =
  'cursor-pointer border-blue-tint/20 bg-blue-bg text-blue hover:border-blue-tint/35 hover:bg-blue-tint/12';

/** A rulebook's quiet line: loading, or why it can't be shown. */
export const pdfNoteClass = 'py-6 text-center text-[14px] text-text2';

/**
 * On a phone the rules page's links keep one line, from the first paint and
 * whatever Save for offline says, in fewer words: Download, Open, Save
 * offline (Saving…, Saved, No space, Try again). Words dropped from sight
 * (rules-more) are still read out; rules-short stands in for them on
 * screen; rules-wide goes altogether. Worn by what holds them.
 */
export const fewerWordsClass =
  'max-md:[&_.rules-more]:sr-only [&_.rules-short]:hidden max-md:[&_.rules-short]:inline max-md:[&_.rules-wide]:hidden';
/** The rules page's Save for offline item, in the reader's toolbar. */
export const rulesLinkClass = `rules-download inline-flex items-center gap-2 text-[14px] font-medium text-blue [transition:opacity_0.15s] hover:opacity-70 max-xs:gap-1.25 ${tapTargetClass}`;

/** A rulebook toolbar icon: 32px to see, with the shared invisible tap area round it. */
export const toolButtonClass =
  'inline-flex size-8 cursor-pointer items-center justify-center rounded-control text-blue [transition:opacity_0.15s] hover:opacity-70 [&_svg]:size-4';

/**
 * The pills of a tinted header (players, time, difficulty, keywords): hairline tags in the header's own ink, so they read
 * on any tint. Set as the style of the pills' container.
 */
export const HEADER_PILLS = {
  '--color-tag-border': 'color-mix(in srgb, var(--color-text) 16%, transparent)',
  '--color-bg2': 'transparent',
  '--color-gold': 'var(--pill-gold, #f2c94c)',
} as CSSProperties;

/** Accent colours turn to the ink too: the app's blue is about 1.7:1 on a light tint. */
export const INK: Record<'dark' | 'light', Record<string, string>> = {
  dark: {
    '--color-dark': '#000000',
    '--color-dark2': '#000000',
    '--color-text': '#000000',
    '--color-text2': '#000000',
    '--color-text3': '#000000',
    '--color-border': 'rgba(0, 0, 0, 0.28)',
    '--color-bg2': 'rgba(255, 255, 255, 0.4)',
    '--color-blue': '#000000',
    '--color-blue2': '#000000',
    '--color-blue-tint': 'rgb(0, 0, 0)',
    '--color-blue-bg': 'rgba(255, 255, 255, 0.6)',
    '--color-blue-bg2': 'rgba(255, 255, 255, 0.8)',
    '--color-blue-fill': '#000000',
    '--color-blue-fill-hover': '#000000',
    '--color-gold': '#000000',
    '--pill-gold': '#8a6500',
    '--color-ok-fg': '#15803d',
    '--color-error-fg': '#b91c1c',
    '--color-on-fill': '#ffffff',
  },
  light: {
    '--color-dark': '#ffffff',
    '--color-dark2': '#ffffff',
    '--color-text': '#ffffff',
    '--color-text2': '#ffffff',
    '--color-text3': '#ffffff',
    '--color-border': 'rgba(255, 255, 255, 0.4)',
    '--color-bg2': 'rgba(0, 0, 0, 0.22)',
    '--color-blue': '#ffffff',
    '--color-blue2': '#ffffff',
    '--color-blue-tint': 'rgb(255, 255, 255)',
    '--color-blue-bg': 'rgba(0, 0, 0, 0.3)',
    '--color-blue-bg2': 'rgba(0, 0, 0, 0.45)',
    '--color-blue-fill': '#ffffff',
    '--color-blue-fill-hover': '#ffffff',
    '--color-gold': '#ffffff',
    '--pill-gold': '#f2c94c',
    '--color-ok-fg': '#4ade80',
    '--color-error-fg': '#ff6b6b',
    '--color-on-fill': '#000000',
  },
};
