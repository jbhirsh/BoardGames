import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import * as fc from 'fast-check';
import { MemoryRouter } from 'react-router';
import { describe, expect, it } from 'vitest';
import PlayersSetup from '../components/PlayersSetup';
import { renameSeat } from '../utils/renameSeat';

describe('PlayersSetup, renaming through setNames', () => {
  // 104 cases, in eight tests so that each is quick.
  it.each([1, 2, 3, 4, 5, 6, 7, 8])(
    'changes exactly what renameSeat changes, for any names, seat and text (%i)',
    async () => {
      const name = fc.string({ maxLength: 12 });
      const table = fc
        .array(name, { minLength: 1, maxLength: 6 })
        .chain((names) => fc.tuple(fc.constant(names), fc.nat(names.length - 1), name));
      await fc.assert(
        fc.property(table, ([names, seat, typed]) => {
          // An input already holding the text fires no change.
          fc.pre(typed !== names[seat]);
          cleanup(); // A failed run leaves its render behind, which the shrinking runs would trip on.
          let next = names;
          render(
            <MemoryRouter>
              <PlayersSetup names={names} setNames={(update) => (next = update(names))} onStart={() => {}} />
            </MemoryRouter>,
          );
          fireEvent.change(screen.getByRole('textbox', { name: `Player ${seat + 1} name` }), {
            target: { value: typed },
          });
          expect(next).toEqual(renameSeat(seat, typed)(names));
        }),
        { numRuns: 13 },
      );
    },
  );
});
