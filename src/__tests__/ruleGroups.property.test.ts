// @vitest-environment node
import * as fc from 'fast-check';
import { expect, it } from 'vitest';
import type { PadField } from '../data/pads';
import type { RuleLine } from '../data/scoreCalculators';
import { groupRules } from '../utils/ruleGroups';

// The words and marks groupRules reads, so most rules made of them reach its branches.
const fragment = fc.constantFrom(
  ...['Optional rule:', '**', 'Science:', 'Solo:', ':', '.', ' ', '\n', 'tie', 'Ties', 'Scoring', 'You win when'],
  ...['gear', 'coin', 'Coins', 'route', '1 space', '| 2 | 2 |', 'The game ends when'],
);
const text = fc.oneof(
  fragment,
  fc.array(fragment, { maxLength: 8 }).map((parts) => parts.join(' ')),
  fc.array(fragment, { maxLength: 8 }).map((parts) => parts.join('')),
  fc.string(),
);
const line: fc.Arbitrary<RuleLine> = fc.record({
  text,
  outcome: fc.constantFrom(undefined, 'win' as const, 'lose' as const, 'neither' as const),
});
const FIELDS: PadField[] = [
  { id: 'gears', label: 'Gears', input: 'number', rule: /gear/ },
  { id: 'coins', label: 'Coins', input: 'number', rule: /coin/i },
  { id: 'one', label: '1 train', input: 'number', cars: 1, rule: /route/ },
  { id: 'two', label: '2 trains', input: 'number', cars: 2, rule: /route/ },
];

it('puts every rule in exactly one group, losing no more than its opening', async () => {
  await fc.assert(
    fc.property(fc.array(line, { maxLength: 8 }), fc.subarray(FIELDS), (rules, fields) => {
      // Numbered in a field grouping never reads, so each rule can be followed.
      const numbered = rules.map((rule, i) => ({ ...rule, part: String(i) }));
      const placed = groupRules(numbered, fields).flatMap((group) => group.lines);
      expect(placed.map((l) => Number(l.part)).sort((a, b) => a - b)).toEqual(rules.map((_, i) => i));
      // What is left may start with a new capital, so its first letter isn't compared.
      for (const l of placed) expect(rules[Number(l.part)]!.text.endsWith(l.text.slice(1))).toBe(true);
    }),
  );
});
