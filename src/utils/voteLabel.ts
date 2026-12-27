/**
 * A vote button's accessible name. It holds the words on the button, so saying them to voice
 * control presses it (WCAG 2.5.3). Where the verb shows, "Vote · 3", the name starts with them.
 */
export function voteLabel(voted: boolean, count: number | undefined, name: string): string {
  const verb = voted ? 'Voted' : 'Vote';
  // unknown while the counts load, or when they didn't
  if (count === undefined) return `${verb} for ${name}`;
  // no count shows until there is one
  if (count === 0) return `${verb} for ${name} (0 votes)`;
  return `${verb} · ${count} ${count === 1 ? 'vote' : 'votes'} for ${name}`;
}
