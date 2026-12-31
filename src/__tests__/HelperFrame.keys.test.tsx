// The frame's keyboard, focus and scroll rules (#886): Escape, where focus goes, and bringing the rulebook up.
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { useState } from 'react';
import HelperFrame from '../components/HelperFrame';

interface Props {
  start?: boolean;
  column?: boolean;
  peek?: boolean;
  onClose?: () => void;
  pressed?: boolean;
  pill?: boolean;
  /** No button that opens it outside the panel, as on a phone's dock. */
  bare?: boolean;
}

/** The frame with two openers, the bar's button and the Ask AI pill. One tab may be pressed. */
function Frame({
  start = false,
  column = false,
  peek = true,
  onClose,
  pressed = true,
  pill = false,
  bare = false,
}: Props) {
  const [open, setOpen] = useState(start);
  const close = () => {
    setOpen(false);
    onClose?.();
  };
  return (
    <>
      {bare ? null : pill ? (
        !open && (
          <button type="button" data-ask-pill data-helper-opener="" onClick={() => setOpen(true)}>
            Pill
          </button>
        )
      ) : (
        <button type="button" data-helper-opener="" onClick={() => setOpen(true)}>
          Opener
        </button>
      )}
      <button type="button" onClick={() => setOpen(true)}>
        Plain
      </button>
      <button type="button">Elsewhere</button>
      <HelperFrame
        column={column}
        peek={peek}
        open={open}
        onOpen={() => setOpen(true)}
        onClose={close}
        header={
          <>
            <button type="button" aria-pressed={pressed} onClick={() => setOpen(true)}>
              Tab
            </button>
            <span>Words</span>
          </>
        }
      >
        <button type="button" onClick={close}>
          Inside
        </button>
      </HelperFrame>
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name, hidden: true });
const escape = () => fireEvent.keyDown(window, { key: 'Escape' });
/** A press that focuses first, as a browser's click does. */
const tap = (name: string) => {
  button(name).focus();
  fireEvent.click(button(name));
};
const panel = () => screen.getByRole('region', { name: 'Rule Helper', hidden: true });

beforeEach(() => {
  window.innerHeight = 800;
});
afterEach(() => {
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Escape', () => {
  it('does nothing while closed, and listens once it opens', () => {
    const onClose = vi.fn();
    render(<Frame onClose={onClose} />);
    escape();
    expect(onClose).not.toHaveBeenCalled();
    tap('Opener');
    escape();
    expect(onClose).toHaveBeenCalledOnce();
    escape();
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('ignores other keys, and an Escape something above it took', () => {
    const onClose = vi.fn();
    render(<Frame start onClose={onClose} />);
    fireEvent.keyDown(window, { key: 'Enter' });
    const taken = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
    taken.preventDefault();
    window.dispatchEvent(taken);
    expect(onClose).not.toHaveBeenCalled();
  });

  it('calls the close handler given last', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { rerender } = render(<Frame start onClose={first} />);
    rerender(<Frame start onClose={second} />);
    escape();
    expect(first).not.toHaveBeenCalled();
    expect(second).toHaveBeenCalledOnce();
  });
});

describe('focus', () => {
  const focused = () => vi.spyOn(HTMLElement.prototype, 'focus');

  it('moves to the pressed tab as it opens from an opener, without scrolling, and back as it closes', () => {
    render(<Frame />);
    button('Opener').focus();
    const spy = focused();
    fireEvent.click(button('Opener'));
    expect(document.activeElement).toBe(button('Tab'));
    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
    spy.mockClear();
    button('Inside').focus();
    spy.mockClear();
    fireEvent.click(button('Inside'));
    expect(document.activeElement).toBe(button('Opener'));
    expect(spy).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('takes no focus when it opens from anything else', () => {
    render(<Frame />);
    tap('Plain');
    expect(document.activeElement).toBe(button('Plain'));
  });

  it('takes focus on its first button where no tab is pressed', () => {
    render(<Frame pressed={false} column />);
    tap('Opener');
    expect(panel()).toContainElement(document.activeElement as HTMLElement);
  });

  it('keeps focus on its tab as it closes with no opener', () => {
    render(<Frame start bare />);
    button('Inside').focus();
    escape();
    expect(document.activeElement).toBe(button('Tab'));
  });

  it('leaves focus alone as it closes while it is elsewhere', () => {
    render(<Frame />);
    tap('Opener');
    button('Elsewhere').focus();
    escape();
    expect(document.activeElement).toBe(button('Elsewhere'));
  });

  it('hands focus back when it was lost, and reads what was focused last to open', () => {
    render(<Frame />);
    button('Opener').focus();
    button('Opener').blur();
    fireEvent.click(button('Opener'));
    expect(document.activeElement).toBe(button('Tab'));
    button('Tab').blur();
    escape();
    expect(document.activeElement).toBe(button('Opener'));
  });

  it('counts a missing active element as lost', () => {
    render(<Frame />);
    tap('Opener');
    button('Elsewhere').focus();
    const active = vi.spyOn(document, 'activeElement', 'get').mockReturnValue(null);
    escape();
    active.mockRestore();
    expect(document.activeElement).toBe(button('Opener'));
  });

  it('finds the pill drawn again, not the one that was pressed', () => {
    render(<Frame pill />);
    const first = button('Pill');
    tap('Pill');
    escape();
    expect(button('Pill')).not.toBe(first);
    expect(document.activeElement).toBe(button('Pill'));
  });

  it('stops listening once unmounted', () => {
    const remove = vi.spyOn(document, 'removeEventListener');
    render(<Frame />).unmount();
    expect(remove).toHaveBeenCalledWith('focusin', expect.any(Function));
  });
});

describe('bringing the rulebook up', () => {
  const reader = (top: number) => {
    const el = document.body.appendChild(document.createElement('section'));
    el.className = 'pdf-reader';
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ top } as DOMRect);
  };

  it('scrolls only past 8px, and not for a press on words', () => {
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy;
    reader(8);
    render(<Frame />);
    fireEvent.click(button('Tab'));
    expect(scrollBy).not.toHaveBeenCalled();
    escape();
    document.querySelector('.pdf-reader')?.remove();
    reader(9);
    fireEvent.click(screen.getByText('Words'));
    expect(scrollBy).not.toHaveBeenCalled();
    fireEvent.click(button('Tab'));
    expect(scrollBy).toHaveBeenCalledWith({ top: 9, behavior: 'smooth' });
  });

  it('jumps without animation for reduced motion, and does nothing without a rulebook', () => {
    const scrollBy = vi.fn();
    window.scrollBy = scrollBy;
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: true } as MediaQueryList);
    render(<Frame />);
    fireEvent.click(button('Tab'));
    expect(scrollBy).not.toHaveBeenCalled();
    escape();
    reader(300);
    fireEvent.click(button('Tab'));
    expect(scrollBy).toHaveBeenCalledWith({ top: 300, behavior: 'instant' });
  });
});

describe('the frame', () => {
  it('is inert only while closed, and hidden from sight only with nothing to peek', () => {
    const { container } = render(<Frame peek />);
    const content = () => button('Inside').parentElement!;
    expect(content()).toHaveAttribute('inert');
    expect(panel()).not.toHaveClass('invisible');
    tap('Opener');
    expect(content()).not.toHaveAttribute('inert');
    expect(container).toBeTruthy();
  });

  it('shows while open even with nothing to peek', () => {
    render(<Frame start peek={false} />);
    expect(panel()).not.toHaveClass('invisible');
  });

  it('comes back at half height after closing from full', () => {
    render(<Frame start />);
    fireEvent.click(button('Make the Rule Helper taller'));
    expect(panel().style.height).toBe('740px');
    escape();
    tap('Opener');
    expect(panel().style.height).toBe('448px');
    expect(button('Make the Rule Helper taller')).toBeInTheDocument();
  });
});
