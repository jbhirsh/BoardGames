import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import KeywordTip from '../components/KeywordTip';
import { KW, KW_HINT } from '../data/keywords';

// The tip's box is placed from the tile's rect, the card's own height and the window's width.
function place(rect: { left: number; width: number; top: number; bottom: number }, inner = 1000, height = 60) {
  vi.stubGlobal('innerWidth', inner);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(height);
  const anchor = document.createElement('button');
  vi.spyOn(anchor, 'getBoundingClientRect').mockReturnValue(rect as DOMRect);
  render(<KeywordTip id="deck-building" anchor={anchor} tipId="t1" />);
  const style = screen.getByRole('tooltip').style;
  return { top: style.top, left: style.left, width: style.width };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('KeywordTip', () => {
  it('says the keyword’s name and meaning, with its id, on the body', () => {
    place({ left: 300, width: 60, top: 300, bottom: 340 });
    const tip = screen.getByRole('tooltip');
    expect(tip.id).toBe('t1');
    expect(tip.parentElement).toBe(document.body);
    expect(tip).toHaveTextContent(KW['deck-building']);
    expect(tip).toHaveTextContent(KW_HINT['deck-building']);
  });

  it('floats above the tile, centred on it', () => {
    // top 300 - gap 8 - height 60; left 300 + 60/2 - 252/2
    expect(place({ left: 300, width: 60, top: 300, bottom: 340 })).toEqual({
      top: '232px',
      left: '204px',
      width: '252px',
    });
  });

  it('goes below when there is no room above, and stays above when the room is exact', () => {
    expect(place({ left: 300, width: 60, top: 40, bottom: 80 }).top).toBe('88px');
    cleanup();
    // 80 - 8 - 60 = 12: exactly the edge, so still above
    expect(place({ left: 300, width: 60, top: 80, bottom: 120 }).top).toBe('12px');
    cleanup();
    expect(place({ left: 300, width: 60, top: 79, bottom: 120 }).top).toBe('128px');
  });

  it('keeps 12px from either side of the window', () => {
    expect(place({ left: 10, width: 60, top: 300, bottom: 340 }).left).toBe('12px');
    cleanup();
    expect(place({ left: 900, width: 60, top: 300, bottom: 340 }).left).toBe('736px');
  });

  it('narrows to the window, less 12px each side', () => {
    expect(place({ left: 100, width: 40, top: 300, bottom: 340 }, 200)).toEqual({
      top: '232px',
      left: '12px',
      width: '176px',
    });
  });

  it('is placed again when the tile it hangs from changes', () => {
    vi.stubGlobal('innerWidth', 1000);
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(60);
    const tile = (left: number) => {
      const el = document.createElement('button');
      vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left, width: 60, top: 300, bottom: 340 } as DOMRect);
      return el;
    };
    const { rerender } = render(<KeywordTip id="social" anchor={tile(300)} tipId="t" />);
    expect(screen.getByRole('tooltip').style.left).toBe('204px');
    rerender(<KeywordTip id="social" anchor={tile(500)} tipId="t" />);
    expect(screen.getByRole('tooltip').style.left).toBe('404px');
  });
});
