/** The shapes of a setup card (see setup.ts, which explains them and re-exports them). */

/** A line's words: plain text, a number that changes with the count, and `{ pick }`, whose words ("Pick a player") are a link to the game's picker, where the group chooses who does what the line says. */
export type SetupText = readonly (string | { n: string } | { pick: string })[];

export interface SetupLine {
  id: string;
  text: SetupText;
  /** The rulebook tab's slug; undefined for the game's own. */
  part?: string;
  /** The rulebook page the line comes from; none for a step the rulebook leaves out (Pick a player to go first). */
  page?: number;
  /** The rulebook's own words on `page`, for the reader to mark. */
  quote?: string;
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
  /**
   * The card has a New players / Experienced choice (the rulebook sets the
   * game up two ways): `lines` takes it as its second argument.
   */
  levels?: boolean;
  /**
   * The card opens by itself with the count picker while no count is known:
   * a game that is set up differently by its player count (Catan with its 5–6
   * extension), so the page asks before it shows a setup.
   */
  asks?: boolean;
  lines: (players: number, experienced?: boolean) => SetupLine[];
}
