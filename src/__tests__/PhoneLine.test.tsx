import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import PhoneLine from '../components/PhoneLine';

function renderLine() {
  return render(
    <ul>
      <PhoneLine id="game-x" name="X" headingLevel={3} meta="2 players" isOpen={false} onToggle={() => {}}>
        <p>detail</p>
      </PhoneLine>
    </ul>,
  ).container;
}

function renderLineWith(action?: React.ReactNode) {
  return render(
    <ul>
      <PhoneLine
        id="game-x"
        name="X"
        headingLevel={3}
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
  it('draws no action column when there is no action', () => {
    expect(renderLine().querySelector('.flex-none.flex-col')).toBeNull();
  });

  it('puts its action in the action column', () => {
    const container = renderLineWith(<a href="/rules">Play</a>);
    expect(container.querySelector('.flex-none.flex-col')).toContainElement(container.querySelector('a'));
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
