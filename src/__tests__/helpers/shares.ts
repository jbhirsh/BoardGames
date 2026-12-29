/** `items` in `count` even shares, numbered from 1. Each test then draws a part of a long list. */
export const shares = <T>(items: readonly T[], count: number): [part: number, items: T[]][] =>
  Array.from({ length: count }, (_, part) => [part + 1, items.filter((_, i) => i % count === part)]);
