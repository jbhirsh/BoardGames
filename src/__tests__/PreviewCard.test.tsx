import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import PreviewCard from '../components/PreviewCard';
import type { PreviewDetails } from '../utils/lookupNotice';

const FARAWAY: PreviewDetails = {
  bggId: 385761,
  name: 'Faraway',
  year: 2023,
  min: 2,
  max: 6,
  mins: 30,
  desc: 'Explore Alula backwards.',
  kw: [],
  section: 'heavy',
  honours: [],
};

describe('PreviewCard', () => {
  it('shows four lines of the description when BoardGameGeek has no summary', () => {
    render(<PreviewCard details={FARAWAY} />);
    const desc = screen.getByText('Explore Alula backwards.');
    expect(desc.tagName).toBe('P');
    expect(desc).toHaveClass('line-clamp-4');
    expect(screen.queryByRole('button', { name: /^(More|Less) about/ })).toBeNull();
  });

  it('shows no description paragraph when there is none to show', () => {
    const { container } = render(<PreviewCard details={{ ...FARAWAY, desc: '' }} />);
    expect(container.querySelector('.line-clamp-4')).toBeNull();
    // The name and the facts remain.
    expect(screen.getByText('Faraway', { exact: false })).toBeInTheDocument();
    expect(screen.getByText('2–6 players · 30 min')).toBeInTheDocument();
  });
});
