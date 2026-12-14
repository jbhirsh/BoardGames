import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent } from '@testing-library/react';
import ArtPager from '../components/ArtPager';
import type { PagerControls } from '../hooks/useVersionPager';

afterEach(cleanup);

const pager = (over: Partial<PagerControls> = {}): PagerControls => ({
  name: 'Base',
  fitting: [{ name: 'Two' }, { name: 'Three' }],
  pages: 3,
  at: 0,
  go: vi.fn(),
  ...over,
});

function view(p: PagerControls) {
  const behind = vi.fn();
  render(
    <div role="presentation" onClick={behind}>
      <ArtPager pager={p} />
    </div>,
  );
  return behind;
}

describe('ArtPager', () => {
  it('draws nothing for one page', () => {
    const { container } = render(<ArtPager pager={pager({ pages: 1, fitting: [] })} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('has a left and a right half, each named for the page it turns to, wrapping round', () => {
    view(pager());
    expect(screen.getByRole('button', { name: 'Previous: Three' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next: Two' })).toBeInTheDocument();
    cleanup();
    view(pager({ at: 2 }));
    expect(screen.getByRole('button', { name: 'Previous: Two' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next: Base' })).toBeInTheDocument();
  });

  it('names a page with no name as nothing rather than failing', () => {
    view(pager({ fitting: [], pages: 2 }));
    expect(screen.getByRole('button', { name: 'Next:' })).toBeInTheDocument();
  });

  it('sits each half on its own side with its arrow pointing outward', () => {
    view(pager());
    const prev = screen.getByRole('button', { name: /^Previous/ });
    const next = screen.getByRole('button', { name: /^Next/ });
    expect(prev.className).toContain(' left-0 ');
    expect(prev.className).not.toContain(' right-0');
    expect(next.className).toContain(' right-0 ');
    expect(next.className).not.toContain(' left-0');
    const arrows = [...document.querySelectorAll('path')];
    expect(arrows.map((a) => a.getAttribute('d'))).toEqual(['m15 5-7 7 7 7', 'm9 5 7 7-7 7']);
    expect(arrows[0]?.closest('span')).toHaveClass('left-0.5');
    expect(arrows[1]?.closest('span')).toHaveClass('right-0.5');
  });

  it('turns a page on a tap without reaching the picture behind', () => {
    const p = pager({ at: 1 });
    const behind = view(p);
    fireEvent.click(screen.getByRole('button', { name: /^Previous/ }));
    expect(p.go).toHaveBeenLastCalledWith(0);
    fireEvent.click(screen.getByRole('button', { name: /^Next/ }));
    expect(p.go).toHaveBeenLastCalledWith(2);
    expect(behind).not.toHaveBeenCalled();
  });

  it('turns a page on a tap on its arrow too, without reaching the picture behind', () => {
    const p = pager({ at: 1 });
    const behind = view(p);
    const [left, right] = [...document.querySelectorAll('path')].map((a) => a.closest('span')!);
    fireEvent.click(left!);
    expect(p.go).toHaveBeenLastCalledWith(0);
    fireEvent.click(right!);
    expect(p.go).toHaveBeenLastCalledWith(2);
    expect(behind).not.toHaveBeenCalled();
  });

  it('shows a dot for each page up to four, the current one lit, and goes to a page on a tap', () => {
    const p = pager({ pages: 4, at: 2, fitting: [{ name: 'Two' }, { name: 'Three' }, { name: 'Four' }] });
    const behind = view(p);
    const dots = ['Base', 'Two', 'Three', 'Four'].map((n) => screen.getByRole('button', { name: n }));
    expect(dots.map((d) => d.getAttribute('aria-current'))).toEqual(['false', 'false', 'true', 'false']);
    expect(dots.map((d) => d.firstElementChild?.className.includes('bg-on-fill/50'))).toEqual([
      true,
      true,
      false,
      true,
    ]);
    expect(dots[2]?.firstElementChild?.className).toContain('bg-on-fill');
    fireEvent.click(dots[3]!);
    expect(p.go).toHaveBeenLastCalledWith(3);
    expect(behind).not.toHaveBeenCalled();
    expect(screen.queryByText(/\d\/\d/)).toBeNull();
  });

  it('counts the pages past four instead of dots', () => {
    view(pager({ pages: 5, at: 1, fitting: [{ name: 'a' }, { name: 'b' }, { name: 'c' }, { name: 'd' }] }));
    expect(screen.getByText('2/5')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Base' })).toBeNull();
  });
});
