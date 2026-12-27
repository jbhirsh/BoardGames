import cards from './setup-cards.json' with { type: 'json' };

/** The tests' setup cards (setup-cards.json), as the `approvedCards` query answers them. */
export const SETUP_CARDS = cards.map((c) => ({ gameId: c.gameId, kind: c.kind, body: JSON.stringify(c.body) }));
