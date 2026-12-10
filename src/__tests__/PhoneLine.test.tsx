import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import PhoneLine from '../components/PhoneLine';

function renderLine(badge?: React.ReactNode) {
  return render(
    <ul>
      <PhoneLine
        id="game-x"
        name="X"
        headingLevel={3}
        badge={badge}
        meta="2 players"
        isOpen={false}
        onToggle={() => {}}
      >
        <p>detail</p>
      </PhoneLine>
    </ul>,
  ).container;
}

function renderLineWith(badge?: React.ReactNode, action?: React.ReactNode) {
  return render(
    <ul>
      <PhoneLine
        id="game-x"
        name="X"
        headingLevel={3}
        badge={badge}
        action={action}
        meta="2 players"
        isOpen={false}
        onToggle={() => {}}
      >
        <p>detail</p>
      </PhoneLine>
    </ul>,
  ).container;
}

describe('PhoneLine', () => {
  it('draws no action column when there is neither an action nor a badge', () => {
    expect(renderLine().querySelector('.flex-none.flex-col')).toBeNull();
    expect(renderLine(false).querySelector('.flex-none.flex-col')).toBeNull();
  });

  it("puts a badge on its action's corner, in the action column", () => {
    const container = renderLineWith(<span data-testid="badge">Soon</span>, <a href="/rules">Play</a>);
    const column = container.querySelector('.flex-none.flex-col') as HTMLElement;
    const badge = container.querySelector('[data-testid="badge"]') as HTMLElement;
    expect(column).toContainElement(badge);
    expect(badge.parentElement).toContainElement(column.querySelector('a') as HTMLElement);
  });

  it('shows a badge alone in the column when there is no action', () => {
    const container = renderLineWith(<span data-testid="badge">Soon</span>);
    expect(container.querySelector('.flex-none.flex-col')).toContainElement(
      container.querySelector('[data-testid="badge"]') as HTMLElement,
    );
  });

  it('shows its short description in a column of its own only when it has one', () => {
    const withShort = render(
      <ul>
        <PhoneLine
          id="g"
          name="X"
          headingLevel={3}
          meta="2 players"
          short="A quick game."
          isOpen={false}
          onToggle={() => {}}
        >
          <p>detail</p>
        </PhoneLine>
      </ul>,
    ).container;
    expect(withShort.querySelector('p.line-clamp-3')).toHaveTextContent('A quick game.');
    expect(renderLine().querySelector('p.line-clamp-3')).toBeNull();
  });
});
