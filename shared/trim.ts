// Trimming characters off a text's ends by walking them. A pattern anchored at the end, such as
// /[.,]+$/, tries every place in a long run that doesn't reach it. That can take seconds.

/** `text` without the characters at its start that `drop` matches, one at a time. */
export function trimStartOf(text: string, drop: RegExp): string {
  const chars = Array.from(text);
  let from = 0;
  while (from < chars.length && drop.test(chars[from] ?? '')) from++;
  return chars.slice(from).join('');
}

/** `text` without the characters at its end that `drop` matches, one at a time. */
export function trimEndOf(text: string, drop: RegExp): string {
  const chars = Array.from(text);
  let to = chars.length;
  while (to > 0 && drop.test(chars[to - 1] ?? '')) to--;
  return chars.slice(0, to).join('');
}
