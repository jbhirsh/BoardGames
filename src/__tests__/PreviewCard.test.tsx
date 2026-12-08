import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, within } from '@testing-library/react';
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

  const facts = (details: Partial<PreviewDetails>) => {
    const { container } = render(<PreviewCard details={{ ...FARAWAY, ...details }} />);
    return container.querySelectorAll('p')[1].textContent;
  };

  it('says players as a single number, a range, or a minimum, and the singular only for one', () => {
    expect(facts({ min: 1, max: 1 })).toBe('1 player · 30 min');
    document.body.innerHTML = '';
    expect(facts({ min: 2, max: 2 })).toBe('2 players · 30 min');
    document.body.innerHTML = '';
    expect(facts({ min: 3, max: 99 })).toBe('3+ players · 30 min');
    document.body.innerHTML = '';
    expect(facts({ min: 3, max: 98 })).toBe('3–98 players · 30 min');
    document.body.innerHTML = '';
    expect(facts({ min: 1, max: 4 })).toBe('1–4 players · 30 min');
  });

  it('leaves the minutes out when BoardGameGeek has none', () => {
    expect(facts({ mins: 0 })).toBe('2–6 players');
  });

  it('shows the year beside the name only when it has one', () => {
    const { container, unmount } = render(<PreviewCard details={FARAWAY} />);
    expect(container.querySelector('p')).toHaveTextContent('Faraway (2023)');
    unmount();
    const bare = render(<PreviewCard details={{ ...FARAWAY, year: undefined }} />);
    expect(bare.container.querySelector('p')!.textContent).toBe('Faraway');
    bare.unmount();
    const zero = render(<PreviewCard details={{ ...FARAWAY, year: 0 }} />);
    expect(zero.container.querySelector('p')!.textContent).toBe('Faraway (0)');
  });

  it('shows the art, decorative at 64px, only when there is some', () => {
    const { container, unmount } = render(<PreviewCard details={{ ...FARAWAY, img: '/art/faraway.webp' }} />);
    const img = container.querySelector('img')!;
    expect(img).toHaveAttribute('src', '/art/faraway.webp');
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('width', '64');
    expect(img).toHaveAttribute('height', '64');
    expect(img).toHaveClass('size-full', 'object-contain');
    expect(img.parentElement).toHaveClass('size-16', 'flex-none');
    expect(container.querySelector('button')).toBeNull();
    unmount();
    expect(render(<PreviewCard details={FARAWAY} />).container.querySelector('img')).toBeNull();
  });

  it('shows the picked cover over its own, and makes the cover a button only with an edit handler', () => {
    const onEditArt = vi.fn();
    const { container } = render(
      <PreviewCard
        details={{ ...FARAWAY, img: '/art/faraway.webp' }}
        artSrc="/art/picked.webp"
        onEditArt={onEditArt}
      />,
    );
    expect(container.querySelector('img')).toHaveAttribute('src', '/art/picked.webp');
    fireEvent.click(screen.getByRole('button', { name: 'Change box art for Faraway' }));
    expect(onEditArt).toHaveBeenCalledTimes(1);
  });

  it('offers the cover button with no picture at all when the game has none', () => {
    const { container } = render(<PreviewCard details={FARAWAY} onEditArt={() => {}} />);
    expect(container.querySelector('img')).toBeNull();
    expect(screen.getByRole('button', { name: 'Change box art for Faraway' })).toBeInTheDocument();
  });

  it('shows no cover when the picked one is null and BoardGameGeek has none', () => {
    const { container } = render(<PreviewCard details={FARAWAY} artSrc={null} />);
    expect(container.querySelector('img')).toBeNull();
  });

  it('spaces and tints the card by whether it sits in the queue, and lets className override the margin', () => {
    const own = render(<PreviewCard details={FARAWAY} />).container.firstElementChild!;
    expect(own).toHaveClass('mt-3.5', 'bg-surface', 'flex', 'rounded-lg', 'border', 'p-3');
    expect(own).not.toHaveClass('bg-bg2');
    expect(own).not.toHaveClass('mt-0.5');
    document.body.innerHTML = '';
    const queued = render(<PreviewCard details={FARAWAY} queued />).container.firstElementChild!;
    expect(queued).toHaveClass('mt-0.5', 'bg-bg2');
    expect(queued).not.toHaveClass('bg-surface');
    expect(queued).not.toHaveClass('mt-3.5');
    document.body.innerHTML = '';
    const custom = render(<PreviewCard details={FARAWAY} queued className="mt-9" />).container.firstElementChild!;
    expect(custom).toHaveClass('mt-9');
    expect(custom).not.toHaveClass('mt-0.5');
    expect(custom).not.toHaveClass('undefined');
  });

  it('lists its keywords by name, keeping a keyword it has no name for', () => {
    render(<PreviewCard details={{ ...FARAWAY, kw: ['party', 'mystery'] }} />);
    const list = screen.getByRole('list', { name: 'Keywords' });
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Party', 'mystery']);
  });

  it('shows no keyword list without keywords', () => {
    render(<PreviewCard details={FARAWAY} />);
    expect(screen.queryByRole('list')).toBeNull();
  });

  describe('with a summary', () => {
    const details = { ...FARAWAY, summary: 'A short line.' };

    it('shows the summary and opens the description with More, closing it with Less', () => {
      render(<PreviewCard details={details} />);
      const more = screen.getByRole('button', { name: 'More about Faraway' });
      expect(more).toHaveTextContent('More');
      expect(more).toHaveAttribute('type', 'button');
      expect(more).toHaveAttribute('aria-expanded', 'false');
      const para = more.closest('p')!;
      expect(more).toHaveAttribute('aria-controls', para.id);
      expect(para.id).not.toBe('');
      expect(para).toHaveTextContent('A short line. More');
      expect(para).not.toHaveTextContent('Explore Alula');
      fireEvent.click(more);
      const less = screen.getByRole('button', { name: 'Less about Faraway' });
      expect(less).toHaveTextContent('Less');
      expect(less).toHaveAttribute('aria-expanded', 'true');
      expect(para).toHaveTextContent('Explore Alula backwards. Less');
      expect(para).not.toHaveTextContent('A short line.');
      fireEvent.click(less);
      expect(para).toHaveTextContent('A short line. More');
    });

    it('offers no More when there is no description beyond it', () => {
      render(<PreviewCard details={{ ...details, desc: '' }} />);
      expect(screen.getByText('A short line.')).toBeInTheDocument();
      expect(screen.queryByRole('button')).toBeNull();
    });
  });
});
