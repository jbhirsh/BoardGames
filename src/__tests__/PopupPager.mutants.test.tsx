import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import PopupPager from '../components/PopupPager';
import type { PagerControls } from '../hooks/useVersionPager';

const pager = (pages: number, at: number, fittingLength = pages - 1): PagerControls => ({
  name: 'Deck',
  fitting: Array.from({ length: fittingLength }, (_, i) => ({ name: `V${i + 1}` })),
  pages,
  at,
  go: vi.fn(),
});

const group = () => screen.getByRole('group', { name: 'Versions' });
const dots = () => Array.from(group().querySelectorAll('button'));

describe('PopupPager', () => {
  it('shows nothing for a single page', () => {
    const { container } = render(<PopupPager pager={pager(1, 0)} />);
    expect(container.querySelector('button')).toBeNull();
    expect(container.querySelector('[role="group"]')).toBeNull();
  });

  it('turns the page with a swipe across what holds it', () => {
    const p = pager(3, 1);
    const { container } = render(<PopupPager pager={p} />);
    fireEvent.pointerDown(container, { clientX: 200, button: 0 });
    fireEvent.pointerUp(window, { clientX: 100, button: 0 });
    expect(p.go).toHaveBeenCalledWith(2);
  });

  it('draws no arrows when a pop-up keeps its dots in the footer', () => {
    render(<PopupPager pager={pager(4, 2)} footDots />);
    expect(screen.queryByRole('button', { name: /^(Previous|Next): / })).toBeNull();
  });

  it('names its arrows for the pages they go to, and turns to them', () => {
    const p = pager(4, 2);
    render(<PopupPager pager={p} />);
    fireEvent.click(screen.getByRole('button', { name: 'Previous: V1' }));
    expect(p.go).toHaveBeenLastCalledWith(1);
    fireEvent.click(screen.getByRole('button', { name: 'Next: V3' }));
    expect(p.go).toHaveBeenLastCalledWith(3);
  });

  it('has no Previous on the first page and no Next on the last', () => {
    const first = render(<PopupPager pager={pager(3, 0)} />);
    expect(screen.queryByRole('button', { name: /^Previous/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Next: V1' })).toBeInTheDocument();
    first.unmount();
    render(<PopupPager pager={pager(3, 2)} />);
    expect(screen.queryByRole('button', { name: /^Next/ })).toBeNull();
    expect(screen.getByRole('button', { name: 'Previous: V1' })).toBeInTheDocument();
  });

  it('labels the first dot with the game and the rest with their versions, and turns to a dot', () => {
    const p = pager(3, 1);
    render(<PopupPager pager={p} />);
    expect(dots().map((d) => d.getAttribute('aria-label'))).toEqual(['Deck', 'V1', 'V2']);
    fireEvent.click(dots()[2]!);
    expect(p.go).toHaveBeenCalledWith(2);
  });

  it('marks the page shown, and no other, by attribute and by fill', () => {
    render(<PopupPager pager={pager(3, 1)} />);
    expect(dots().map((d) => d.getAttribute('aria-current'))).toEqual([null, 'true', null]);
    // One marker, not a recoloured dot, so it can slide: it sits over the second dot (44px a dot, centred).
    const marker = document.querySelector<HTMLElement>('[aria-hidden="true"].bg-white')!;
    expect(marker.style.transform).toBe('translate(62px, -50%)');
  });

  it('glides a track of every dot under a window of seven that follows the page', () => {
    const track = (at: number) => {
      const { unmount } = render(<PopupPager pager={pager(13, at)} />);
      const group = screen.getByRole('group', { name: 'Versions' });
      const out = {
        dots: dots().length,
        width: group.style.width,
        shift: (group.firstElementChild as HTMLElement).style.transform,
        reachable: dots()
          .filter((d) => d.tabIndex !== -1)
          .map((d) => d.getAttribute('aria-label')),
      };
      unmount();
      return out;
    };
    expect(track(0)).toMatchObject({ dots: 13, width: '310px', shift: 'translateX(0px)' });
    expect(track(0).reachable[0]).toBe('Deck');
    expect(track(4).reachable[0]).toBe('V1');
    expect(track(12).reachable).toEqual(['V6', 'V7', 'V8', 'V9', 'V10', 'V11', 'V12']);
    expect(track(12).shift).toBe('translateX(-264px)');
  });

  it('labels a page with no name as empty', () => {
    render(<PopupPager pager={pager(3, 0, 1)} />);
    expect(dots().map((d) => d.getAttribute('aria-label'))).toEqual(['Deck', 'V1', '']);
  });
});
