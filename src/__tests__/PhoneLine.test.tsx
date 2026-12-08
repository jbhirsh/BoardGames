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

describe('PhoneLine', () => {
  it('draws no badge row when there is no badge, whether it is missing or false', () => {
    expect(renderLine().querySelector('.mt-0\\.75:not(.line-meta)')).toBeNull();
    expect(renderLine(false).querySelector('div.mt-0\\.75')).toBeNull();
  });

  it('puts a badge in its own row between the name and the meta line', () => {
    const container = renderLine(<span data-testid="badge">Soon</span>);
    const row = container.querySelector('div.mt-0\\.75') as HTMLElement;
    expect(row).toContainElement(container.querySelector('[data-testid="badge"]') as HTMLElement);
    const info = row.parentElement!;
    const order = [...info.children].map((c) => c.tagName + (c.classList.contains('line-meta') ? '.meta' : ''));
    expect(order).toEqual(['H3', 'DIV', 'P.meta']);
  });
});
