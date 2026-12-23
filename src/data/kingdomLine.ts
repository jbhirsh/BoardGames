/**
 * Whether an approved setup card would drop Dominion's Choose Kingdom cards
 * button, which hangs on the line id `kingdom`: the API refuses such an
 * approval, and the review sheet says why (the API's copy is in
 * api/_resolvers/gameCards.ts).
 */
export const lacksKingdom = (gameId: string, part: string, card: { lines: readonly { id: string }[] }): boolean =>
  gameId === 'dominion' && (part === '' || part === 'intrigue') && !card.lines.some((l) => l.id === 'kingdom');
