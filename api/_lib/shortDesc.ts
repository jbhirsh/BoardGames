// The first sentence of a description: the one line a moved game's card
// shows when BoardGameGeek has no summary for it (_resolvers/moves.ts). The
// client's copy (src/utils/shortDesc.ts) does the same for the wishlist's
// cards; the two trees can't import each other, so shortDesc.property.test.ts
// holds them equal for any text.

/** The first sentence of `desc`, or all of it when it has no full stop. */
export function shortDesc(desc: string): string {
  // A closing quote or bracket after the stop stays with the sentence.
  const m = /^(.*?[.!?][”"')\]]*)(?=\s|$)/s.exec(desc.trim());
  return m ? m[1] : desc.trim();
}
