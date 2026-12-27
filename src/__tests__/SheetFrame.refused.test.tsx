import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import SheetFrame from '../components/SheetFrame';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { swipeAway } from './helpers/swipeAway';

describe('a swipe a sheet refuses', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('brings the sheet and its backdrop back, and the next swipe asks again', () => {
    stubMatchMedia(true);
    const onClose = vi.fn(() => false);
    render(
      <SheetFrame title="Edit" onClose={onClose}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog');
    swipeAway(dialog);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(dialog.style.transform).toBe('');
    expect((dialog.previousElementSibling as HTMLElement).style.opacity).toBe('');
    swipeAway(dialog);
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('leaves a sheet that closes where the slide put it', () => {
    stubMatchMedia(true);
    render(
      <SheetFrame title="Edit" onClose={() => {}}>
        <p>Inside</p>
      </SheetFrame>,
    );
    const dialog = screen.getByRole('dialog');
    swipeAway(dialog);
    expect(dialog.style.transform).toBe('translateY(110%)');
  });
});
