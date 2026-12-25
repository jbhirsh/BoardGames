// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { SECTIONS_MAX } from '../data/writeUpLimits';
import {
  checkMessage,
  flagsStillThere,
  publishProblem,
  withNewSection,
  withSection,
  withoutSection,
  type EditSection,
} from '../utils/writeUpEdit';

const s = (heading: string, body = 'Some text.', unsourced: string[] = []): EditSection => ({
  heading,
  body,
  unsourced,
  tooLong: [],
});

describe('editing the sections', () => {
  it('changes one, removes one and adds an empty one, leaving the rest as they were', () => {
    const sections = [s('A', 'a', ['7']), s('B')];
    expect(withSection(sections, 1, { body: 'b' })).toEqual([s('A', 'a', ['7']), s('B', 'b')]);
    expect(withoutSection(sections, 0)).toEqual([s('B')]);
    expect(withNewSection(sections)).toEqual([...sections, s('', '')]);
  });

  it("keeps a section's long notes when its heading changes, and drops them when its text does", () => {
    const sections = [{ ...s('A'), tooLong: ['23 words, over 20'] }];
    expect(withSection(sections, 0, { heading: 'B' })[0]!.tooLong).toEqual(['23 words, over 20']);
    expect(withSection(sections, 0, { body: 'Short.' })[0]!.tooLong).toEqual([]);
  });

  it('adds none past the most a write-up takes', () => {
    const full = Array.from({ length: SECTIONS_MAX }, (_, i) => s(`H${i}`));
    expect(withNewSection(full)).toEqual(full);
  });
});

describe('publishProblem', () => {
  it('passes a write-up that keeps the rules, as trimmed', () => {
    expect(publishProblem([s(' The Race ', ' Go. '), s('Tiles')])).toBeNull();
  });

  it('says what keeps one from being published', () => {
    // No sections is how the owner clears a write-up.
    expect(publishProblem([])).toBeNull();
    const many = (n: number) => Array.from({ length: n }, (_, i) => s(`Heading ${i}`));
    expect(publishProblem(many(SECTIONS_MAX))).toBeNull();
    expect(publishProblem(many(SECTIONS_MAX + 1))).toBe('A write-up has at most 5 sections.');
    expect(publishProblem(many(1))).toBeNull();
    expect(publishProblem([s('A'), s('  ')])).toBe('Section 2 needs a heading.');
    expect(publishProblem([s('A', ' ')])).toBe('Section 1 needs some text.');
    expect(publishProblem([s('h'.repeat(61))])).toBe("Section 1's heading is longer than 60 characters.");
    expect(publishProblem([s('A', 'b'.repeat(1001))])).toBe("Section 1's text is longer than 1000 characters.");
    expect(publishProblem([s('A\nB')])).toBe("Section 1's heading is more than one line.");
    expect(publishProblem([s('Same'), s(' Same ')])).toBe('Two sections are headed “Same”: give each its own heading.');
  });
});

describe('checkMessage', () => {
  it('names each flagged word, as one or as a list', () => {
    expect(checkMessage(['gems'])).toBe('Check: ‘gems’ isn’t in the rulebook or the description.');
    expect(checkMessage(['7', 'Knizia', '2019'])).toBe(
      'Check: ‘7’, ‘Knizia’ and ‘2019’ aren’t in the rulebook or the description.',
    );
  });
});

describe('flagsStillThere', () => {
  it('keeps the flags still in the heading or text, as typed, and drops the rest', () => {
    expect(flagsStillThere(s('In 7 Rounds', 'Pick up gems.', ['7', 'gems', 'Knizia', 'GEMS']))).toEqual(['7', 'gems']);
    expect(flagsStillThere(s('Heading', 'Text.'))).toEqual([]);
  });
});
