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
  it('draws nothing with neither a lead nor keywords', () => {
    expect(render(<KeywordsLine />).container).toBeEmptyDOMElement();
    expect(render(<KeywordsLine kw={[]} />).container).toBeEmptyDOMElement();
  });

  it('draws a lead alone, with no keyword row', () => {
    const { container } = render(<KeywordsLine lead={<b>Lead</b>} />);
    expect(container).toHaveTextContent('Lead');
    expect(container.firstElementChild?.children).toHaveLength(1);
  });

  it('draws keywords alone, and a lead before them', () => {
    const { container } = render(inApp(<KeywordsLine lead={<b>Lead</b>} kw={['strategy']} />));
    expect(container.firstElementChild?.children).toHaveLength(2);
    expect(container.firstElementChild?.firstElementChild).toHaveTextContent('Lead');
    expect(render(inApp(<KeywordsLine kw={['strategy']} />)).container.firstElementChild?.children).toHaveLength(1);
  });
});
