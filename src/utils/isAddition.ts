// A module of its own: every visit's cards load it, and poll.ts would come along.

/** A friend's addition to a poll (pollSlug in poll.ts): no pop-up and nothing to edit, as it isn't ours. */
export const isAddition = (game: { slug: string }): boolean => game.slug.startsWith('bgg-');
