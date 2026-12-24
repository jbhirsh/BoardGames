/** The shapes of a setup card, as the page draws one (setupCardOf, in gameCards.ts, builds it from a stored card). */

/** A line's words: text, count-varying numbers, `{ pick }` linking the picker. */
export type SetupText = readonly (string | { n: string } | { pick: string })[];

/** One citation: rulebook page, its words (marked in reader), tab slug if a tab. */
export interface Cite {
  page: number;
  /** The page a quote cut by a page break ends on (#594), always `page + 1`. */
  endPage?: number;
  quote?: string;
  part?: string;
}

/** First source's page, quote and tab; up to five more as `more`. */
export interface Cites {
  /** The rulebook tab's slug; undefined for the game's own. */
  part?: string;
  /** The rulebook page the line comes from; none for a line the rulebook leaves out. */
  page?: number;
  /** The page `quote` ends on, when a page break cuts it. */
  endPage?: number;
  /** The rulebook's own words on `page`, for the reader to mark. */
  quote?: string;
  /** The line's other sources, each on its own page. */
  more?: Cite[];
}

/** Every place a line cites, the first then the rest, in the order its chips show. */
export const citesIn = (l: Cites): Cite[] =>
  l.page === undefined
    ? []
    : [
        {
          page: l.page,
          ...(l.endPage === undefined ? {} : { endPage: l.endPage }),
          ...(l.quote === undefined ? {} : { quote: l.quote }),
          ...(l.part === undefined ? {} : { part: l.part }),
        },
        ...(l.more ?? []),
      ];

export interface SetupLine extends Cites {
  id: string;
  text: SetupText;
}

/** A game's card: the counts it covers and the lines for one of them. */
export interface SetupCard {
  /** Every player count the card has lines for, in order. */
  counts: readonly number[];
  /**
   * What a chip says for a rulebook tab: the tab's short name before the
   * page ("5–6 p.3"). A line of the game's own rulebook says only "p.3".
   */
  tags: Readonly<Record<string, string>>;
  /** A New players / Experienced choice; `lines` takes it second. */
  levels?: boolean;
  /** Opens with the count picker while unknown, for count-dependent setups (Catan with 5–6). */
  asks?: boolean;
  lines: (players: number, experienced?: boolean) => SetupLine[];
}
