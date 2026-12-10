import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PopupPager from '../components/PopupPager';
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

  it('shows no more than seven dots and keeps the chosen one among them', () => {
    for (const at of [0, 3, 6, 12]) {
      const { unmount } = render(<PopupPager pager={pager(13, at)} />);
      expect(dots()).toHaveLength(7);
      expect(screen.getByRole('group', { name: 'Versions' }).querySelector('[aria-current]')).not.toBeNull();
      unmount();
    }
  });
});
