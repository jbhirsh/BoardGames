// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { sectionsProblem } from '../../api/_lib/writeUp';
import { BODY_MAX, HEADING_MAX, SECTIONS_MAX, SECTIONS_MIN } from '../data/writeUpLimits';

// Write-up limits are written twice; both tested at each limit and one past.

const section = (i: number, heading = `Heading ${i}`, body = 'Some text.') => ({ heading, body });
const many = (n: number) => Array.from({ length: n }, (_, i) => section(i));

describe("the sheet's write-up limits", () => {
  it('take as many sections as the API, and no more or fewer', () => {
    expect(sectionsProblem(many(SECTIONS_MIN))).toBeNull();
    expect(sectionsProblem(many(SECTIONS_MAX))).toBeNull();
    expect(sectionsProblem(many(SECTIONS_MIN - 1))).not.toBeNull();
    expect(sectionsProblem(many(SECTIONS_MAX + 1))).not.toBeNull();
  });

  it('take as long a heading and body as the API, and no longer', () => {
    expect(sectionsProblem([section(0, 'h'.repeat(HEADING_MAX))])).toBeNull();
    expect(sectionsProblem([section(0, 'h'.repeat(HEADING_MAX + 1))])).not.toBeNull();
    expect(sectionsProblem([section(0, 'Heading', 'b'.repeat(BODY_MAX))])).toBeNull();
    expect(sectionsProblem([section(0, 'Heading', 'b'.repeat(BODY_MAX + 1))])).not.toBeNull();
  });
});
