/**
 * Whether approving a setup card would drop Dominion's Choose Kingdom button (line id `kingdom`).
 * The API refuses that (api/_resolvers/gameCards.ts), and the review sheet says why.
 */
export const lacksKingdom = (gameId: string, part: string, card: { lines: readonly { id: string }[] }): boolean =>
  gameId === 'dominion' && (part === '' || part === 'intrigue') && !card.lines.some((l) => l.id === 'kingdom');
