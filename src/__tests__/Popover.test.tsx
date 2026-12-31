import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen, fireEvent, within, cleanup } from '@testing-library/react';
import Popover from '../components/Popover';

// Popover: a button with a floating list. Layout is stubbed and the panel's place
// read back.

const sized = (innerWidth: number, innerHeight: number) => {
  vi.stubGlobal('innerWidth', innerWidth);
  vi.stubGlobal('innerHeight', innerHeight);
};
const buttonBox = (box: { left: number; top: number; bottom: number }) =>
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
    ...box,
    right: box.left + 20,
    width: 20,
    height: box.bottom - box.top,
    x: box.left,
    y: box.top,
    toJSON: () => ({}),
  });
const panelHeight = (h: number) => vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(h);

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function setup(activate?: { onClick: () => void; expanded: boolean; controls: string }, inText = false) {
  const outer = vi.fn();
  const view = render(
    <div role="presentation" onClick={outer}>
      <Popover
        className="wrap-cls"
        buttonClassName={(open) => (open ? 'btn-cls btn-open' : 'btn-cls')}
        label="Add-ons"
        title="Add-ons list"
        trigger={<i>+</i>}
        activate={activate}
        inText={inText}
      >
        <p>the body</p>
      </Popover>
      <button type="button">elsewhere</button>
    </div>,
  );
  const button = () => screen.getByRole('button', { name: 'Add-ons' });
  const panel = () =>
    document.querySelector<HTMLElement>('[id]:not([id=""])[role="group"], [role="tooltip"], [role="dialog"]');
  return { ...view, outer, button, panel };
}

describe('the popover button', () => {
  it('shows its trigger, named for a screen reader, and the panel only once opened', () => {
    const { button, panel, container } = setup();
    expect(button()).toHaveTextContent('+');
    expect(button()).toHaveAttribute('type', 'button');
    expect(button().parentElement).toHaveClass('wrap-cls');
    expect(container.querySelector('.wrap-cls')!.tagName).toBe('SPAN');
    expect(button()).toHaveClass('btn-cls');
    expect(button()).not.toHaveClass('btn-open');
    expect(button()).toHaveAttribute('aria-expanded', 'false');
    expect(button()).not.toHaveAttribute('aria-controls');
    expect(button()).not.toHaveAttribute('aria-describedby');
    expect(panel()).toBeNull();
    expect(screen.queryByText('the body')).not.toBeInTheDocument();
  });

  it('opens on hover and closes when the pointer leaves', () => {
    const { button, panel } = setup();
    fireEvent.mouseEnter(button());
    expect(panel()).not.toBeNull();
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(button()).toHaveClass('btn-open');
    fireEvent.mouseLeave(button());
    expect(panel()).toBeNull();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('pins on a click, staying after the pointer leaves, and a second click closes it', () => {
    const { button, panel } = setup();
    fireEvent.click(button());
    expect(panel()).not.toBeNull();
    fireEvent.mouseLeave(button());
    expect(panel()).not.toBeNull();
    fireEvent.click(button());
    expect(panel()).toBeNull();
  });

  it('lets a tap own the state: the hover before its click does not keep it open', () => {
    const { button, panel } = setup();
    fireEvent.mouseEnter(button());
    fireEvent.click(button());
    // Pinned by the click, so leaving does not close it.
    fireEvent.mouseLeave(button());
    expect(panel()).not.toBeNull();
    fireEvent.click(button());
    // The click unpinned it, and the hover it set was cleared, so it is shut.
    expect(panel()).toBeNull();
  });

  it('stops a click on the button and in the panel from reaching the row behind them', () => {
    const { button, panel, outer } = setup();
    fireEvent.click(button());
    fireEvent.click(panel()!);
    fireEvent.click(screen.getByText('the body'));
    fireEvent.click(screen.getByText('Add-ons list'));
    expect(outer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('elsewhere'));
    expect(outer).toHaveBeenCalledTimes(1);
  });
});

describe('the popover panel', () => {
  it('is a labelled group on the body, tied to its button, with its title and body', () => {
    const { button, panel, container } = setup();
    fireEvent.click(button());
    const group = screen.getByRole('group', { name: 'Add-ons list' });
    expect(group).toBe(panel());
    expect(container.contains(group)).toBe(false);
    expect(group.parentElement).toHaveAttribute('role', 'presentation');
    expect(group.parentElement!.parentElement!.tagName).toBe('ASIDE');
    expect(group.parentElement!.parentElement!.parentElement).toBe(document.body);
    expect(button()).toHaveAttribute('aria-controls', group.id);
    expect(group.id).not.toBe('');
    expect(group).toHaveAttribute('aria-labelledby', `${group.id}-title`);
    const title = within(group).getByText('Add-ons list');
    expect(title.id).toBe(`${group.id}-title`);
    expect(title).toHaveClass('mb-2', 'text-[12px]', 'font-semibold', 'uppercase', 'text-text3');
    expect(within(group).getByText('the body')).toBeInTheDocument();
    expect(group).toHaveClass('z-1100', 'animate-pop-in', 'rounded-control', 'border', 'bg-surface', 'text-left');
    expect(button()).not.toHaveAttribute('aria-describedby');
  });

  it('gives each popover its own id', () => {
    render(
      <>
        <Popover className="" buttonClassName={() => ''} label="One" title="One" trigger="1">
          a
        </Popover>
        <Popover className="" buttonClassName={() => ''} label="Two" title="Two" trigger="2">
          b
        </Popover>
      </>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'One' }));
    fireEvent.click(screen.getByRole('button', { name: 'Two' }));
    const [one, two] = screen.getAllByRole('group');
    expect(one.id).not.toBe(two.id);
  });
});

describe('where the panel sits', () => {
  const open = (box: { left: number; top: number; bottom: number }, h: number, w = 1000, ih = 800) => {
    sized(w, ih);
    buttonBox(box);
    panelHeight(h);
    const view = setup();
    fireEvent.click(view.button());
    return view.panel()!;
  };

  it('hangs 6px under the button, at its left edge, 260px wide, fixed to the viewport', () => {
    const p = open({ left: 50, top: 100, bottom: 130 }, 80);
    expect(p.style.position).toBe('fixed');
    expect(p.style.top).toBe('136px');
    expect(p.style.left).toBe('50px');
    expect(p.style.width).toBe('260px');
  });

  it('keeps 8px from the left edge of the screen', () => {
    expect(open({ left: -20, top: 100, bottom: 130 }, 80).style.left).toBe('8px');
  });

  it('keeps 8px from the right edge, however far right the button is', () => {
    // 400 wide: the panel's 260 leaves its left at 400 - 260 - 8.
    expect(open({ left: 390, top: 100, bottom: 130 }, 80, 400).style.left).toBe('132px');
  });

  it('keeps its left where the button is when that is inside both edges', () => {
    expect(open({ left: 132, top: 100, bottom: 130 }, 80, 400).style.left).toBe('132px');
    cleanup();
    expect(open({ left: 9, top: 100, bottom: 130 }, 80, 400).style.left).toBe('9px');
  });

  it('narrows to 16px less than the screen, on one too small for its 260px', () => {
    const p = open({ left: 0, top: 100, bottom: 130 }, 80, 200);
    expect(p.style.width).toBe('184px');
    expect(p.style.left).toBe('8px');
  });

  it('is 260px at exactly the width where 16px of room is left, and narrows below', () => {
    expect(open({ left: 0, top: 100, bottom: 130 }, 80, 276).style.width).toBe('260px');
  });

  it('goes above the button when below would run off the bottom and there is room above', () => {
    const p = open({ left: 50, top: 720, bottom: 760 }, 80);
    // above = 720 - 6 - 80
    expect(p.style.top).toBe('634px');
  });

  it('stays below when it just fits above the bottom margin of 8px', () => {
    // below = 706 + 6 = 712; 712 + 80 = 792 = 800 - 8, not past it.
    expect(open({ left: 50, top: 690, bottom: 706 }, 80).style.top).toBe('712px');
  });

  it('goes above when below is one pixel past the bottom margin', () => {
    // below = 713; 713 + 80 = 793 > 792; above = 690 - 6 - 80 = 604.
    expect(open({ left: 50, top: 690, bottom: 707 }, 80).style.top).toBe('604px');
  });

  it('stays below when there is no room above either, as above would start under 8px', () => {
    // above = 93 - 6 - 80 = 7.
    expect(open({ left: 50, top: 93, bottom: 790 }, 80).style.top).toBe('796px');
  });

  it('goes above when above begins exactly 8px from the top', () => {
    // above = 94 - 6 - 80 = 8.
    expect(open({ left: 50, top: 94, bottom: 790 }, 80).style.top).toBe('8px');
  });

  it('is placed afresh each time it opens', () => {
    sized(1000, 800);
    panelHeight(80);
    const box = buttonBox({ left: 50, top: 100, bottom: 130 });
    const { button, panel } = setup();
    fireEvent.click(button());
    expect(panel()!.style.top).toBe('136px');
    fireEvent.click(button());
    box.mockRestore();
    buttonBox({ left: 70, top: 200, bottom: 240 });
    fireEvent.click(button());
    expect(panel()!.style.top).toBe('246px');
    expect(panel()!.style.left).toBe('70px');
  });
});

describe('closing', () => {
  it('closes on Escape, not on another key', () => {
    const { button, panel } = setup();
    fireEvent.click(button());
    fireEvent.keyDown(document, { key: 'Enter' });
    fireEvent.keyDown(document, { key: 'a' });
    expect(panel()).not.toBeNull();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('closes a hovered panel too on Escape, so the pointer resting on the button cannot reopen it unasked', () => {
    const { button, panel } = setup();
    fireEvent.mouseEnter(button());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(panel()).toBeNull();
  });

  it('closes on a press anywhere else, and not on one on the button or in the panel', () => {
    const { button, panel } = setup();
    fireEvent.click(button());
    fireEvent.pointerDown(button());
    fireEvent.pointerDown(screen.getByText('the body'));
    fireEvent.pointerDown(panel()!);
    expect(panel()).not.toBeNull();
    fireEvent.pointerDown(screen.getByText('elsewhere'));
    expect(panel()).toBeNull();
  });

  it('closes when the page scrolls, anywhere in it, and when the window resizes', () => {
    const { button, panel, container } = setup();
    fireEvent.click(button());
    fireEvent.scroll(container.firstElementChild!);
    expect(panel()).toBeNull();
    fireEvent.click(button());
    fireEvent.scroll(window);
    expect(panel()).toBeNull();
    fireEvent.click(button());
    fireEvent.resize(window);
    expect(panel()).toBeNull();
  });

  it('listens to the page only while open, and lets go of it on closing', () => {
    const onWindow = vi.spyOn(window, 'addEventListener');
    const offWindow = vi.spyOn(window, 'removeEventListener');
    const onDoc = vi.spyOn(document, 'addEventListener');
    const offDoc = vi.spyOn(document, 'removeEventListener');
    const { button } = setup();
    const added = () => [...onWindow.mock.calls, ...onDoc.mock.calls].map((c) => c[0]);
    expect(added()).not.toContain('scroll');
    expect(added()).not.toContain('resize');
    expect(added()).not.toContain('keydown');
    expect(added()).not.toContain('pointerdown');
    fireEvent.click(button());
    expect(onWindow.mock.calls.filter((c) => c[0] === 'scroll').map((c) => c[2])).toEqual([true]);
    expect(onWindow.mock.calls.map((c) => c[0])).toContain('resize');
    expect(onDoc.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['keydown', 'pointerdown']));
    expect(offWindow.mock.calls.map((c) => c[0])).not.toContain('scroll');
    fireEvent.click(button());
    expect(offWindow.mock.calls.filter((c) => c[0] === 'scroll').map((c) => c[2])).toEqual([true]);
    expect(offWindow.mock.calls.map((c) => c[0])).toContain('resize');
    expect(offDoc.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['keydown', 'pointerdown']));
  });

  it('lets go of the page when it is taken away while open', () => {
    const offDoc = vi.spyOn(document, 'removeEventListener');
    const { button, unmount } = setup();
    fireEvent.click(button());
    expect(offDoc.mock.calls.map((c) => c[0])).not.toContain('keydown');
    unmount();
    expect(offDoc.mock.calls.map((c) => c[0])).toEqual(expect.arrayContaining(['keydown', 'pointerdown']));
  });
});

describe('a button that already does something (activate)', () => {
  const activate = (expanded = false) => ({ onClick: vi.fn(), expanded, controls: 'full-list' });

  it('shows the full list state, not its own, and controls the list it names', () => {
    const a = activate(true);
    const { button } = setup(a);
    expect(button()).toHaveAttribute('aria-expanded', 'true');
    expect(button()).toHaveAttribute('aria-controls', 'full-list');
    cleanup();
    const closed = setup(activate(false));
    expect(closed.button()).toHaveAttribute('aria-expanded', 'false');
  });

  it('previews on hover as a tooltip described by the button, not a labelled group', () => {
    const { button, panel } = setup(activate());
    fireEvent.mouseEnter(button());
    const tip = screen.getByRole('tooltip');
    expect(tip).toBe(panel());
    expect(button()).toHaveAttribute('aria-describedby', tip.id);
    expect(button()).toHaveAttribute('aria-controls', 'full-list');
    expect(tip).not.toHaveAttribute('aria-labelledby');
    expect(screen.queryByRole('group')).not.toBeInTheDocument();
    fireEvent.mouseLeave(button());
    expect(panel()).toBeNull();
    expect(button()).not.toHaveAttribute('aria-describedby');
  });

  it('has no preview to show once the full list is open', () => {
    const { button, panel } = setup(activate(true));
    fireEvent.mouseEnter(button());
    expect(panel()).toBeNull();
    expect(button()).not.toHaveAttribute('aria-describedby');
  });

  it('does its own thing on a click, never pinning the panel, and drops the preview', () => {
    const a = activate();
    const { button, panel, outer } = setup(a);
    fireEvent.mouseEnter(button());
    expect(panel()).not.toBeNull();
    fireEvent.click(button());
    expect(a.onClick).toHaveBeenCalledTimes(1);
    expect(panel()).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    fireEvent.click(button());
    expect(a.onClick).toHaveBeenCalledTimes(2);
    expect(panel()).toBeNull();
  });

  it('previews again when the pointer comes back, and closes the preview on Escape', () => {
    const { button, panel } = setup(activate());
    fireEvent.mouseEnter(button());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(panel()).toBeNull();
    fireEvent.mouseEnter(button());
    expect(panel()).not.toBeNull();
  });
});

describe('a popover on words in a sentence', () => {
  it('stays shut under a passing pointer', () => {
    const { button, panel } = setup(undefined, true);
    fireEvent.mouseEnter(button());
    expect(panel()).toBeNull();
  });

  it('takes Escape for itself, so a sheet under it stays open', () => {
    const { button, panel } = setup(undefined, true);
    fireEvent.click(button());
    const sheet = vi.fn();
    window.addEventListener('keydown', sheet);
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(panel()).toBeNull();
    expect(sheet).not.toHaveBeenCalled();
    window.removeEventListener('keydown', sheet);
  });

  it('closes on a tap anywhere else, which reaches nothing under it', () => {
    const { button, panel, outer } = setup(undefined, true);
    fireEvent.click(button());
    const over = panel()!.previousElementSibling!;
    expect(over).toHaveClass('fixed', 'inset-0', 'z-1099');
    // The press alone closes nothing: its click would then land on the page.
    fireEvent.pointerDown(over);
    expect(panel()).not.toBeNull();
    fireEvent.click(over);
    expect(panel()).toBeNull();
    expect(outer).not.toHaveBeenCalled();
    expect(over).not.toBeInTheDocument();
  });

  it('is wider, for a row of pictures, and still kept on the screen', () => {
    sized(400, 800);
    buttonBox({ left: 390, top: 100, bottom: 130 });
    panelHeight(80);
    const { button, panel } = setup(undefined, true);
    fireEvent.click(button());
    expect(panel()!.style.width).toBe('288px');
    expect(panel()!.style.left).toBe('104px');
  });

  it('is opened by the keys that press a button, and no other', () => {
    const { button, panel } = setup(undefined, true);
    expect(button()).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(button(), { key: 'a' });
    expect(panel()).toBeNull();
    // Kept from the page, which Space would scroll.
    expect(fireEvent.keyDown(button(), { key: ' ' })).toBe(false);
    expect(panel()).not.toBeNull();
    fireEvent.keyDown(button(), { key: 'Enter' });
    expect(panel()).toBeNull();
  });

  it('is a dialog that takes the focus, and gives it back when it closes', () => {
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    const { button, panel } = setup(undefined, true);
    fireEvent.click(button());
    const dialog = screen.getByRole('dialog', { name: 'Add-ons list' });
    expect(dialog).toBe(panel());
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveFocus();
    expect(dialog).toHaveAttribute('tabindex', '-1');
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button()).toHaveFocus();
    // Neither may scroll the page, which would close the panel.
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }], [{ preventScroll: true }]]);
    cleanup();
    const plain = setup();
    fireEvent.click(plain.button());
    expect(plain.panel()).not.toHaveAttribute('aria-modal');
    expect(plain.panel()).not.toHaveAttribute('tabindex');
    expect(document.body).toHaveFocus();
  });

  it('closes on a Tab, which goes on from the words', () => {
    const { button, panel } = setup(undefined, true);
    fireEvent.click(button());
    fireEvent.keyDown(panel()!, { key: 'a' });
    expect(panel()).not.toBeNull();
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    // Left to the browser, which moves on from what has the focus.
    expect(fireEvent.keyDown(panel()!, { key: 'Tab' })).toBe(true);
    expect(panel()).toBeNull();
    expect(button()).toHaveFocus();
    expect(focus.mock.calls).toEqual([[{ preventScroll: true }]]);
    cleanup();
    const plain = setup();
    fireEvent.click(plain.button());
    fireEvent.keyDown(plain.panel()!, { key: 'Tab' });
    expect(plain.panel()).not.toBeNull();
    expect(document.body).toHaveFocus();
  });

  it('has a Close only a screen reader finds, which gives the focus back', () => {
    const { button, panel, outer } = setup(undefined, true);
    fireEvent.click(button());
    const shut = screen.getByRole('button', { name: 'Close' });
    expect(shut).toHaveClass('sr-only');
    act(() => shut.focus());
    expect(panel()).not.toBeNull();
    fireEvent.click(shut);
    expect(panel()).toBeNull();
    expect(button()).toHaveFocus();
    expect(outer).not.toHaveBeenCalled();
    cleanup();
    fireEvent.click(setup().button());
    expect(screen.queryByRole('button', { name: 'Close' })).not.toBeInTheDocument();
  });

  it('closes on Escape, and covers the page only when tap-only', () => {
    const { button, panel } = setup(undefined, true);
    fireEvent.click(button());
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(panel()).toBeNull();
    cleanup();
    const plain = setup();
    fireEvent.click(plain.button());
    expect(plain.panel()!.previousElementSibling).toBeNull();
  });
});
