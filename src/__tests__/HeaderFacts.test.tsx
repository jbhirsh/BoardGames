import { render } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { FactPills, KeywordsLine } from '../components/HeaderFacts';
import { FilterProvider } from '../context/FilterContext';
import { MemoryRouter } from 'react-router';

const inApp = (ui: React.ReactElement) => (
  <MemoryRouter>
    <FilterProvider>{ui}</FilterProvider>
  </MemoryRouter>
);

describe('FactPills', () => {
  it('shows each fact it is given, and only those', () => {
    const only = render(<FactPills players="2–4" />).container;
    expect(only).toHaveTextContent('2–4');
    expect(only.querySelectorAll('svg')).toHaveLength(1);
    const time = render(<FactPills dur="30 min" />).container;
    expect(time).toHaveTextContent('30 min');
    expect(time.querySelectorAll('svg')).toHaveLength(1);
    const none = render(<FactPills />).container;
    expect(none.querySelectorAll('svg')).toHaveLength(0);
  });
});

describe('KeywordsLine', () => {
  it('draws nothing with neither keywords nor the expansion tile', () => {
    expect(render(inApp(<KeywordsLine />)).container).toBeEmptyDOMElement();
    expect(render(inApp(<KeywordsLine kw={[]} />)).container).toBeEmptyDOMElement();
  });

  it('draws the expansion tile alone, or ahead of the keywords', () => {
    const alone = render(inApp(<KeywordsLine expansion />)).container;
    expect(alone.querySelectorAll('li')).toHaveLength(1);
    const both = render(inApp(<KeywordsLine expansion kw={['strategy']} />)).container;
    expect(Array.from(both.querySelectorAll('li'), (li) => li.textContent)).toEqual(['Expansion', 'Strategy']);
  });
});
