import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import ExpansionTag from '../components/ExpansionTag';
import { CollectionFixture } from './helpers/GamesFixture';
import { SHELF } from './helpers/collection';

describe('ExpansionTag', () => {
  it('names the base game, and says it is owned only when the collection has it', () => {
    const { container, unmount } = render(
      <CollectionFixture>
        <ExpansionTag base={SHELF[0].name} />
      </CollectionFixture>,
    );
    expect(container).toHaveTextContent(`Expansion for ${SHELF[0].name} (owned)`);
    unmount();
    const other = render(
      <CollectionFixture>
        <ExpansionTag base="A Game We Lack" />
      </CollectionFixture>,
    );
    expect(other.container).toHaveTextContent(/^Expansion for A Game We Lack$/);
  });

  it('is a round pill by default and a squarer, wrapping one in a list row', () => {
    const { rerender } = render(
      <CollectionFixture>
        <ExpansionTag base="Catan" />
      </CollectionFixture>,
    );
    const tag = () => screen.getByText(/Expansion for Catan/);
    expect(tag()).toHaveClass('rounded-[999px]');
    expect(tag()).not.toHaveClass('rounded-control');
    expect(tag()).not.toHaveClass('whitespace-normal');
    rerender(
      <CollectionFixture>
        <ExpansionTag base="Catan" wrap />
      </CollectionFixture>,
    );
    expect(tag()).toHaveClass('rounded-control', 'whitespace-normal');
    expect(tag()).not.toHaveClass('rounded-[999px]');
  });
});
