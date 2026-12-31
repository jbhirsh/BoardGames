import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import HelperFrame from '../components/HelperFrame';

/** The dock with a toggle's stand-in for its tabs, its open state its own. */
function Dock({ onClose, peek = true, start = false }: { onClose?: () => void; peek?: boolean; start?: boolean }) {
  const [open, setOpen] = useState(start);
  return (
    <>
      <div data-testid="page">
        <div data-testid="box" />
      </div>
      <HelperFrame
        column={false}
        peek={peek}
        open={open}
        onOpen={() => setOpen(true)}
        onClose={() => {
          setOpen(false);
          onClose?.();
        }}
        header={
          <button type="button" aria-pressed="false" onClick={() => setOpen(true)}>
            Setup
          </button>
        }
      >
        <p>Steps</p>
      </HelperFrame>
    </>
  );
}

const panel = () => screen.getByRole('region', { name: 'Rule Helper' });
const handle = () => screen.getByRole('button', { name: /Rule Helper/ });
const pointer = (type: 'pointerDown' | 'pointerMove' | 'pointerUp', clientY: number) =>
  fireEvent[type](handle(), { clientY, button: 0, pointerId: 1 });
/** A drag of the handle by `dy`. */
const drag = (dy: number) => {
  pointer('pointerDown', 500);
  pointer('pointerMove', 500 + dy);
  pointer('pointerUp', 500 + dy);
};

beforeEach(() => {
  Element.prototype.setPointerCapture = () => {};
  window.innerHeight = 800;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('the dock', () => {
  it('stays down, its content inert, until its handle is pressed, then covers 56% of the screen', () => {
    render(<Dock />);
    expect(panel().style.height).toBe('448px');
    expect(panel().style.translate).toContain('--dock-peek');
    fireEvent.click(handle());
    expect(panel().style.translate).toBe('0px');
    expect(handle()).toHaveAccessibleName('Make the Rule Helper taller');
    fireEvent.click(handle());
    expect(panel().style.height).toBe('740px');
    expect(handle()).toHaveAccessibleName('Make the Rule Helper shorter');
  });

  it('hides wholly when there are no tabs to peek', () => {
    render(<Dock peek={false} />);
    expect(panel().style.translate).toBe('0px 100%');
    expect(panel()).toHaveClass('invisible');
  });

  it('opens and grows when dragged up, and shrinks or closes when dragged down', () => {
    render(<Dock />);
    drag(-80);
    expect(handle()).toHaveAccessibleName('Make the Rule Helper taller');
    drag(-80);
    expect(handle()).toHaveAccessibleName('Make the Rule Helper shorter');
    drag(80);
    expect(handle()).toHaveAccessibleName('Make the Rule Helper taller');
    drag(80);
    expect(handle()).toHaveAccessibleName('Open the Rule Helper');
  });

  it('stays down after a drag too small to move it a step', () => {
    render(<Dock />);
    for (const dy of [80, -20]) {
      drag(dy);
      expect(panel().style.translate).toContain('--dock-peek');
      expect(panel().style.transition).toBe('');
      expect(handle()).toHaveAccessibleName('Open the Rule Helper');
    }
  });

  it('forgets a press that left the handle before it dragged', () => {
    render(<Dock />);
    pointer('pointerDown', 500);
    fireEvent.pointerLeave(handle());
    pointer('pointerMove', 400);
    pointer('pointerUp', 400);
    expect(handle()).toHaveAccessibleName('Open the Rule Helper');
  });

  it('isn’t closed by a scroll while a sheet is over it', () => {
    render(<Dock start />);
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('aria-modal', 'true');
    fireEvent.touchStart(sheet);
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(200);
    fireEvent.scroll(window);
    fireEvent.scroll(window);
    expect(handle()).toHaveAccessibleName('Make the Rule Helper taller');
    sheet.remove();
  });

  it('closes from full height when dragged far down, and a small drag moves nothing', () => {
    render(<Dock start />);
    drag(-80);
    drag(3);
    expect(handle()).toHaveAccessibleName('Make the Rule Helper shorter');
    drag(300);
    expect(handle()).toHaveAccessibleName('Open the Rule Helper');
  });

  it('closes when the visitor scrolls the page past 24px, not when the page scrolls itself', () => {
    const onClose = vi.fn();
    render(<Dock start onClose={onClose} />);
    const box = screen.getByTestId('box');
    box.scrollTop = 100;
    fireEvent.scroll(box);
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.wheel(box);
    fireEvent.scroll(box);
    box.scrollTop = 200;
    fireEvent.scroll(box);
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("isn't closed by scrolling its own content", () => {
    const onClose = vi.fn();
    render(<Dock start onClose={onClose} />);
    const own = screen.getByText('Steps');
    fireEvent.wheel(own);
    fireEvent.scroll(own);
    own.scrollTop = 200;
    fireEvent.scroll(own);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('closes on Escape, unless a sheet is over it', () => {
    const onClose = vi.fn();
    render(<Dock start onClose={onClose} />);
    const sheet = document.body.appendChild(document.createElement('div'));
    sheet.setAttribute('aria-modal', 'true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).not.toHaveBeenCalled();
    sheet.remove();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("takes the keyboard's height off the bottom while a keyboard is up", () => {
    const view = Object.assign(new EventTarget(), { height: 400, offsetTop: 0 });
    vi.stubGlobal('visualViewport', view);
    render(<Dock start />);
    act(() => void view.dispatchEvent(new Event('resize')));
    expect(panel().style.height).toBe('400px');
    expect(panel().style.bottom).toBe('400px');
    vi.unstubAllGlobals();
  });

  it('brings the rulebook to the top when a tab opens it from further down the header', () => {
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy;
    const reader = document.body.appendChild(document.createElement('section'));
    reader.className = 'pdf-reader';
    vi.spyOn(reader, 'getBoundingClientRect').mockReturnValue({ top: 300 } as DOMRect);
    render(<Dock />);
    fireEvent.click(screen.getByRole('button', { name: 'Setup' }));
    expect(scrollBy).toHaveBeenCalledWith({ top: 300, behavior: 'smooth' });
    // Already open, a tab only changes what shows.
    fireEvent.click(screen.getByRole('button', { name: 'Setup' }));
    expect(scrollBy).toHaveBeenCalledOnce();
    reader.remove();
  });
});
