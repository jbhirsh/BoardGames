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
  render(
    <CardPopup
      id="p"
      anchor="game-azul"
      name="Azul"
      players="2–4"
      short="Tiles."
      kw={[]}
      imgEdge="#336699"
      onClose={onClose}
    />,
  );
  return { onClose, panel: screen.getByRole('dialog', { name: 'About Azul' }) };
}

describe('CardPopup', () => {
  it('fades its cover band from a pastel of the art’s complementary colour into the sheet’s surface', () => {
    open();
    expect(document.querySelector<HTMLElement>('[data-sheet-grab]')!.style.backgroundImage).toMatch(
      /^linear-gradient\(.*color-mix\(in srgb, .*30%, white( 70%)?\).*var\(--color-surface\)\)$/,
    );
  });

  it('is never pulled or closed by a wheel or a mouse drag', () => {
    const { onClose, panel } = open();
    for (const deltaY of [-80, -160, -240, -320, -400, -480]) fireEvent.wheel(panel, { deltaY });
    fireEvent.pointerDown(panel, { pointerType: 'mouse', pointerId: 1, clientY: 10 });
    fireEvent.pointerMove(panel, { pointerType: 'mouse', pointerId: 1, clientY: 300 });
    fireEvent.pointerUp(panel, { pointerType: 'mouse', pointerId: 1, clientY: 300 });
    expect(panel.style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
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
    expect(document.querySelector('.pick-backdrop')).toHaveStyle({ opacity: '0' });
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
    expect(document.querySelector('.pick-backdrop')).toHaveStyle({ opacity: '0' });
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
    fireEvent.wheel(document.querySelector('.pick-backdrop')!, { deltaY: 50 });
    expect(vi.spyOn(scroller, 'scrollBy')).toHaveBeenCalledWith({ top: 50 });
  });

  it('puts the owner’s pencil over the box art, beside it and not in the title row', () => {
    stubResizeObserver();
    render(
      <CardPopup
        id="p"
        anchor="game-azul"
        name="Azul"
        img="/azul.png"
        players="2–4"
        short="Tiles."
        kw={[]}
        artEdit={<button type="button">Edit Azul</button>}
        onClose={vi.fn()}
      />,
    );
    const pencil = screen.getByRole('button', { name: 'Edit Azul' });
    expect(pencil.parentElement).toContainElement(screen.getByAltText('Azul box art'));
    expect(pencil.parentElement).toHaveClass('relative');
  });

  it('draws no pencil without art to put it on', () => {
    stubResizeObserver();
    render(
      <CardPopup
        id="p"
        anchor="game-azul"
        name="Azul"
        players="2–4"
        short="Tiles."
        kw={[]}
        artEdit={<button type="button">Edit Azul</button>}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('button', { name: 'Edit Azul' })).toBeNull();
  });
});
