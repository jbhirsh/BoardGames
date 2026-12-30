// Taking Markdown links and tags out of text by walking it. The patterns for them try every opening
// mark in a long run that never closes. On text from outside, that can take seconds.

/**
 * `text` with each Markdown link `[label](address)` replaced by `put(label)`. With `images`, a `!`
 * before a link goes with it.
 */
export function replaceLinks(text: string, put: (label: string) => string, { images = false } = {}): string {
  let out = '';
  let done = 0;
  let open = text.indexOf('[');
  while (open !== -1) {
    const close = text.indexOf(']', open + 1);
    if (close === -1) break;
    const end = text.charAt(close + 1) === '(' ? text.indexOf(')', close + 2) : -1;
    // With no address after it, no `[` before this `]` opens a link either.
    if (end === -1) {
      open = text.indexOf('[', close + 1);
      continue;
    }
    const from = images && open > done && text.charAt(open - 1) === '!' ? open - 1 : open;
    out += text.slice(done, from) + put(text.slice(open + 1, close));
    done = end + 1;
    open = text.indexOf('[', done);
  }
  return out + text.slice(done);
}

/** `text` with each tag, from a `<` to the next `>`, taken out. */
export function stripTags(text: string): string {
  const pieces = text.split('>');
  const last = pieces.length - 1;
  return pieces
    .map((piece, i) => {
      if (i === last) return piece;
      const open = piece.indexOf('<');
      return open === -1 ? `${piece}>` : piece.slice(0, open);
    })
    .join('');
}
