import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import CardPopup from '../components/CardPopup';
import { stubResizeObserver } from './helpers/stubResizeObserver';
import { stubMatchMedia } from './helpers/stubMatchMedia';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function open(onClose = vi.fn()) {
  stubResizeObserver();
  render(<CardPopup id="p" name="Azul" players="2–4" short="Tiles." kw={[]} imgEdge="#336699" onClose={onClose} />);
  return { onClose, panel: screen.getByRole('dialog', { name: 'About Azul' }) };
}

describe('CardPopup', () => {
  it('fades its cover band from a pastel of the art’s complementary colour into the sheet’s surface', () => {
    open();
    expect(document.querySelector<HTMLElement>('[data-sheet-grab]')!.style.backgroundImage).toMatch(
      /^linear-gradient\(.*color-mix\(in srgb, .*30%, white( 70%)?\).*var\(--color-surface\)\)$/,
    );
  });

  it('follows a wheel pulled further up at the top, and closes past the distance', () => {
    const { onClose, panel } = open();
    for (const deltaY of [-40, -60, -80, -100, -120]) fireEvent.wheel(panel, { deltaY });
    expect(panel.style.transform).toBe('translateY(180px)');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('fades the backdrop as a wheel pull past the distance sends the sheet away', () => {
    vi.useFakeTimers();
    stubMatchMedia((q) => q.includes('max-width'));
    const { panel } = open();
    for (const deltaY of [-40, -60, -80, -100, -120, -140, -160, -180, -200, -220, -240, -260]) {
      fireEvent.wheel(panel, { deltaY });
    }
    vi.runAllTimers();
    vi.useRealTimers();
    expect(panel.style.transform).toBe('translateY(110%)');
    expect(panel.previousElementSibling).toHaveStyle({ opacity: '0' });
  });

  it('slides away and fades its backdrop before it closes, however it is closed, on a phone', () => {
    stubMatchMedia((q) => q.includes('max-width'));
    const { onClose, panel } = open();
    // The entrance animation the close cancels.
    const cancel = vi.fn();
    panel.getAnimations = () => [{ cancel } as unknown as Animation];
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(cancel).toHaveBeenCalledOnce();
    expect(panel.style.transform).toBe('translateY(110%)');
    expect(panel.previousElementSibling).toHaveStyle({ opacity: '0' });
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.transitionEnd(panel);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('dissolves instead of sliding on a wider screen', () => {
    stubMatchMedia(false);
    const { onClose, panel } = open();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(panel.style.transform).toBe('');
    expect(panel).toHaveStyle({ opacity: '0' });
    expect(panel.previousElementSibling).toHaveStyle({ opacity: '0' });
    fireEvent.transitionEnd(panel);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('closes at once for a visitor who asked for reduced motion', () => {
    stubMatchMedia(true);
    const { onClose } = open();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('scrolls the sheet from a wheel over the dimmed area', () => {
    open();
    const scroller = document.querySelector<HTMLElement>('[data-sheet-scroll]')!;
    scroller.scrollBy = vi.fn() as typeof scroller.scrollBy;
    fireEvent.wheel(document.querySelector('[data-sheet-scroll]')!.closest('.fixed')!, { deltaY: 50 });
    expect(scroller.scrollBy).toHaveBeenCalledWith({ top: 50 });
  });

  it('ignores momentum: a shrinking wheel at the top does not start a pull', () => {
    const { panel } = open();
    for (const deltaY of [-80, -40, -20]) fireEvent.wheel(panel, { deltaY });
    expect(panel.style.transform).toBe('');
  });
});
