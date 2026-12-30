import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import SheetFrame from '../components/SheetFrame';
import { stubMatchMedia } from './helpers/stubMatchMedia';

describe('SheetFrame', () => {
  it('is a modal dialog named by its label, focusable by script only, around its children', () => {
    render(
      <SheetFrame label="Add a game" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Add a game' });
    expect(dialog).toHaveAttribute('aria-modal', 'true');
    expect(dialog).toHaveAttribute('tabindex', '-1');
    expect(dialog).toContainElement(screen.getByText('Inside'));
  });

  it('shows an aside beside the close button, and a wider pop-up for the xl size', () => {
    render(
      <SheetFrame title="Wide" size="xl" aside={<span>3 of 10</span>} onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const close = screen.getByRole('button', { name: /close/i });
    expect(close.parentElement).toContainElement(screen.getByText('3 of 10'));
    expect(screen.getByRole('dialog', { name: 'Wide' }).className).toContain('sm:max-w-240');
  });

  it('lets a title that wraps push its header taller than 48px, with room above and below, rather than spill out of it', () => {
    render(
      <SheetFrame title="How many are playing?" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const header = screen.getByRole('heading', { name: 'How many are playing?' }).parentElement!;
    expect(header).toHaveClass('min-h-12', 'py-1');
    expect(header).not.toHaveClass('h-12');
  });

  it('gives a centred pop-up a header 5px taller with its title 5px lower, as it has no grab bar above it', () => {
    render(
      <SheetFrame title="How many are playing?" onClose={() => {}} centered>
        <p>Inside</p>
      </SheetFrame>,
    );
    const header = screen.getByRole('heading', { name: 'How many are playing?' }).parentElement!;
    expect(header).toHaveClass('min-h-13.25', 'pt-2.25', 'pb-1');
    expect(header).not.toHaveClass('min-h-12', 'py-1');
  });

  it('sets a quiet title at 16px semibold and the usual one at 22px bold', () => {
    const { unmount } = render(
      <SheetFrame title="Chat" quietTitle onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    expect(screen.getByRole('heading', { name: 'Chat' })).toHaveClass('text-[16px]', 'font-semibold');
    expect(screen.getByRole('heading', { name: 'Chat' })).not.toHaveClass('text-[22px]');
    unmount();
    render(
      <SheetFrame title="Form" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    expect(screen.getByRole('heading', { name: 'Form' })).toHaveClass('text-[22px]', 'font-bold');
    expect(screen.getByRole('heading', { name: 'Form' })).not.toHaveClass('text-[16px]');
  });

  it('draws a title icon before the heading, hidden from assistive tech, and none when there is no icon', () => {
    const { unmount } = render(
      <SheetFrame title="Ask" icon={<svg data-testid="pic" />} onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const heading = screen.getByRole('heading', { name: 'Ask' });
    expect(heading).toContainElement(screen.getByTestId('pic'));
    expect(screen.getByTestId('pic').parentElement).toHaveAttribute('aria-hidden', 'true');
    unmount();
    render(
      <SheetFrame title="Plain" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    expect(screen.getByRole('heading', { name: 'Plain' }).children).toHaveLength(0);
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(
      <SheetFrame label="Add a game" onClose={onClose}>
        <p>Inside</p>
      </SheetFrame>,
    );
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('rises from the bottom of a phone, unless centred, which keeps it in the middle at every width', () => {
    const { unmount } = render(
      <SheetFrame label="Sheet" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    expect(screen.getByRole('dialog').parentElement).toHaveClass('items-end', 'sm:items-center');
    unmount();
    render(
      <SheetFrame label="Sheet" onClose={() => {}} centered>
        <p>Inside</p>
      </SheetFrame>,
    );
    const frame = screen.getByRole('dialog').parentElement!;
    expect(frame).toHaveClass('items-center');
    expect(frame).not.toHaveClass('items-end');
  });

  it('has a grab handle and slides away when its header is swiped down past the distance, then closes', () => {
    stubMatchMedia((q) => q.includes('max-width'));
    const onClose = vi.fn();
    render(
      <SheetFrame title="Filters" onClose={onClose}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    expect(dialog.querySelector('[data-sheet-grab]')).not.toBeNull();
    const head = screen.getByRole('heading', { name: 'Filters' });
    fireEvent.touchStart(head, { touches: [{ clientY: 100 }] });
    fireEvent.touchMove(head, { touches: [{ clientY: 260 }] });
    fireEvent.touchEnd(head);
    expect(dialog.style.transform).toBe('translateY(110%)');
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.transitionEnd(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it('stays put for a sideways swipe that drifts downward, which turns a page', () => {
    stubMatchMedia(() => true);
    const onClose = vi.fn();
    render(
      <SheetFrame title="Stats" onClose={onClose}>
        <p>Body</p>
      </SheetFrame>,
    );
    const body = screen.getByText('Body');
    fireEvent.touchStart(body, { touches: [{ clientX: 300, clientY: 100 }] });
    fireEvent.touchMove(body, { touches: [{ clientX: 280, clientY: 108 }] });
    fireEvent.touchMove(body, { touches: [{ clientX: 100, clientY: 300 }] });
    expect(screen.getByRole('dialog').style.transform).toBe('');
    fireEvent.touchEnd(body);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('SheetFrame wheel and mouse', () => {
  it('is never pulled or closed by a wheel pull or a mouse drag', () => {
    const onClose = vi.fn();
    render(
      <SheetFrame title="Filters" onClose={onClose}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog', { name: 'Filters' });
    for (let i = 0; i < 4; i++) fireEvent.wheel(dialog, { deltaY: -400 });
    fireEvent.pointerDown(dialog, { pointerType: 'mouse', pointerId: 1, clientY: 10 });
    fireEvent.pointerMove(dialog, { pointerType: 'mouse', pointerId: 1, clientY: 400 });
    fireEvent.pointerUp(dialog, { pointerType: 'mouse', pointerId: 1, clientY: 400 });
    expect(dialog.style.transform).toBe('');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('SheetFrame stacked over another sheet', () => {
  it('closes only the upper sheet when a mouse click lands on its backdrop', () => {
    stubMatchMedia(false);
    const closeLower = vi.fn();
    const closeUpper = vi.fn();
    render(
      <SheetFrame label="Lower" onClose={closeLower}>
        <SheetFrame label="Upper" onClose={closeUpper}>
          <p>Top</p>
        </SheetFrame>
      </SheetFrame>,
    );
    const lower = screen.getByRole('dialog', { name: 'Lower' });
    const capture = vi.fn();
    lower.setPointerCapture = capture;
    const backdrop = screen.getByRole('dialog', { name: 'Upper' }).previousElementSibling!;
    // The press bubbles through React to the lower sheet, which must not start a drag and capture the pointer.
    fireEvent.pointerDown(backdrop, { pointerType: 'mouse', pointerId: 1, clientY: 10 });
    expect(capture).not.toHaveBeenCalled();
    fireEvent.click(backdrop);
    expect(closeUpper).toHaveBeenCalledTimes(1);
    expect(closeLower).not.toHaveBeenCalled();
  });
});
