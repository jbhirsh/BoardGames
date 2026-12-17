import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PopupPager, { VersionDots } from '../components/PopupPager';
import type { VersionPager } from '../hooks/useVersionPager';

const pager = (pages: number, at: number): VersionPager => ({
  name: 'Deck',
  fitting: Array.from({ length: pages - 1 }, (_, i) => ({ name: `V${i + 1}` })) as VersionPager['fitting'],
  pages,
  at,
  cur: undefined,
  shown: { name: 'Deck' } as VersionPager['shown'],
  go: vi.fn(),
});

const dots = () => screen.getByRole('group', { name: 'Versions' }).querySelectorAll('button');

describe('PopupPager dots', () => {
  it('shows every dot while they fit', () => {
    render(<PopupPager pager={pager(5, 2)} />);
    expect(dots()).toHaveLength(5);
  });

  it('reaches no more than seven dots at once and keeps the chosen one among them', () => {
    for (const at of [0, 3, 6, 12]) {
      const { unmount } = render(<PopupPager pager={pager(13, at)} />);
      expect([...dots()].filter((d) => d.tabIndex !== -1)).toHaveLength(7);
      expect([...dots()].find((d) => d.hasAttribute('aria-current'))!.tabIndex).not.toBe(-1);
      expect(screen.getByRole('group', { name: 'Versions' }).querySelector('[aria-current]')).not.toBeNull();
      unmount();
    }
  });
});

describe('VersionDots', () => {
  it('draws plain dots on the page colour for a footer, and none for a single page', () => {
    const { container, rerender } = render(<VersionDots pager={pager(3, 1)} plain />);
    expect(dots()).toHaveLength(3);
    expect(container.querySelector('.bg-text3\\/60')).not.toBeNull();
    expect(container.querySelector('.bg-dark')).not.toBeNull();
    expect(container.querySelector('.backdrop-blur-\\[6px\\]')).toBeNull();
    rerender(<VersionDots pager={pager(1, 0)} plain />);
    expect(screen.queryByRole('group', { name: 'Versions' })).toBeNull();
  });

  it('keeps the dark pill over art when not plain', () => {
    const { container } = render(<VersionDots pager={pager(3, 0)} />);
    expect(container.querySelector('.backdrop-blur-\\[6px\\]')).not.toBeNull();
  });
});
