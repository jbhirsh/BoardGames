import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import LineMeta from '../components/LineMeta';

describe('LineMeta', () => {
  const line = (props: Partial<React.ComponentProps<typeof LineMeta>> = {}) =>
    render(
      <p>
        <LineMeta players="2–4" dur="30 min" difficulty="Light" {...props} />
      </p>,
    ).container.firstElementChild!;

  it('joins what is known with dots, and leaves out what is not', () => {
    expect(line()).toHaveTextContent('2–4 players · 30 min · Light');
    expect(line({ players: '', dur: '' })).toHaveTextContent(/^Light$/);
    expect(line({ difficulty: null })).toHaveTextContent('2–4 players · 30 min');
  });

  it('says "player" for one', () => {
    expect(line({ players: '1' })).toHaveTextContent('1 player · 30 min');
  });

  it('drops the word players where the line is narrow, unless it is told to wrap', () => {
    const word = (el: Element) => Array.from(el.querySelectorAll('span')).find((s) => s.textContent === ' players')!;
    expect(word(line())).toHaveClass('[@container_(max-width:225px)]:hidden');
    expect(word(line({ wrap: true })).className).toBe('');
  });
});
