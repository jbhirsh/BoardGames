// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { voteLabel } from '../utils/voteLabel';

describe('voteLabel', () => {
  it('holds the words the button shows, so voice control finds it', () => {
    for (const voted of [false, true]) {
      for (const count of [1, 2, 41]) {
        const shown = `${voted ? 'Voted' : 'Vote'} · ${count}`;
        expect(voteLabel(voted, count, 'Splendor').startsWith(shown)).toBe(true);
      }
    }
  });

  it('counts one vote and many', () => {
    expect(voteLabel(false, 1, 'Splendor')).toBe('Vote · 1 vote for Splendor');
    expect(voteLabel(true, 3, 'Splendor')).toBe('Voted · 3 votes for Splendor');
  });

  it('says there are none while the button shows the verb alone', () => {
    expect(voteLabel(false, 0, 'Splendor')).toBe('Vote for Splendor (0 votes)');
    expect(voteLabel(true, 0, 'Splendor')).toBe('Voted for Splendor (0 votes)');
  });
});
