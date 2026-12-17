import { afterEach, describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, render } from '@testing-library/react';
import { useRef } from 'react';
import { usePageSwipe } from '../hooks/usePageSwipe';

afterEach(cleanup);

function Pop({ go, wide }: { go: (to: number) => void; wide: boolean }) {
  const marker = useRef<HTMLSpanElement>(null);
  usePageSwipe(marker, 3, 1, go);
  return (
    <div data-swipe-box={wide || undefined} data-testid="box">
      <div data-testid="hero">
        <span ref={marker} hidden />
      </div>
      <p data-testid="body">Words</p>
      <input data-testid="field" />
    </div>
  );
}

const drag = (el: Element, from: number, to: number) => {
  fireEvent.pointerDown(el, { clientX: from, button: 0 });
  fireEvent.pointerUp(window, { clientX: to });
};

describe('usePageSwipe, over a whole pop-up', () => {
  it('turns the page from anywhere in a box marked data-swipe-box, not only the strip the marker is in', () => {
    const go = vi.fn();
    const { getByTestId } = render(<Pop go={go} wide />);
    drag(getByTestId('body'), 200, 100);
    expect(go).toHaveBeenLastCalledWith(2);
    drag(getByTestId('body'), 100, 200);
    expect(go).toHaveBeenLastCalledWith(0);
  });

  it('keeps to the marker’s own parent without the mark', () => {
    const go = vi.fn();
    const { getByTestId } = render(<Pop go={go} wide={false} />);
    drag(getByTestId('body'), 200, 100);
    expect(go).not.toHaveBeenCalled();
    drag(getByTestId('hero'), 200, 100);
    expect(go).toHaveBeenCalledWith(2);
  });

  it('leaves a mouse drag across a pop-up’s text to select it, while a finger still turns the page', () => {
    const go = vi.fn();
    const { getByTestId } = render(<Pop go={go} wide />);
    fireEvent.pointerDown(getByTestId('body'), { clientX: 200, button: 0, pointerType: 'mouse' });
    fireEvent.pointerUp(window, { clientX: 100 });
    expect(go).not.toHaveBeenCalled();
    fireEvent.pointerDown(getByTestId('body'), { clientX: 200, button: 0, pointerType: 'touch' });
    fireEvent.pointerUp(window, { clientX: 100 });
    expect(go).toHaveBeenCalledWith(2);
  });

  it('keeps a pop-up body’s text selectable, and a picture’s box not', () => {
    const { getByTestId } = render(<Pop go={vi.fn()} wide />);
    expect(getByTestId('box')).toHaveClass('touch-pan-y');
    expect(getByTestId('box')).not.toHaveClass('select-none');
    cleanup();
    const narrow = render(<Pop go={vi.fn()} wide={false} />);
    expect(narrow.getByTestId('hero')).toHaveClass('select-none');
  });

  it('leaves a drag that starts in a field alone', () => {
    const go = vi.fn();
    const { getByTestId } = render(<Pop go={go} wide />);
    drag(getByTestId('field'), 200, 100);
    expect(go).not.toHaveBeenCalled();
  });
});
