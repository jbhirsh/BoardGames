import { describe, it, expect, vi, afterEach } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useRef } from 'react';
import { useGrowFrom } from '../hooks/useGrowFrom';
import { stubMatchMedia } from './helpers/stubMatchMedia';

/** A column and the button it grows out of. */
function Grows({ open, on = true }: { open: boolean; on?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  const shown = useGrowFrom(panel, open, on);
  return (
    <>
      <button type="button" data-helper-opener="">
        Rule Helper
      </button>
      <div ref={panel} data-testid="column">
        {shown ? 'shown' : 'gone'}
      </div>
    </>
  );
}

/** Web Animations, which jsdom has none of: each animation it was asked for. */
function stubAnimate() {
  const made: { frames: Keyframe[]; motion: { onfinish?: () => void; cancel: () => void } }[] = [];
  Element.prototype.animate = vi.fn((frames: Keyframe[]) => {
    const motion = { cancel: vi.fn() };
    made.push({ frames, motion });
    return motion as unknown as Animation;
  });
  return made;
}

afterEach(() => {
  delete (Element.prototype as Partial<Element>).animate;
  vi.unstubAllGlobals();
});

const column = () => screen.getByTestId('column');

describe('useGrowFrom', () => {
  it('grows the column out of its button, and keeps it on screen while it shrinks back', () => {
    const made = stubAnimate();
    const view = render(<Grows open={false} />);
    view.rerender(<Grows open />);
    expect(made[0].frames.at(-1)).toEqual({ transform: 'none', opacity: 1 });
    view.rerender(<Grows open={false} />);
    expect(made[1].frames[0]).toEqual({ transform: 'none', opacity: 1 });
    expect(column()).toHaveTextContent('shown');
    act(() => made[1].motion.onfinish?.());
    expect(column()).toHaveTextContent('gone');
  });

  it('opens and closes in place for someone who asked for less motion', () => {
    stubMatchMedia(() => true);
    const made = stubAnimate();
    const view = render(<Grows open={false} />);
    view.rerender(<Grows open />);
    view.rerender(<Grows open={false} />);
    expect(made).toEqual([]);
    expect(column()).toHaveTextContent('gone');
  });

  it('does nothing for a dock, or without Web Animations', () => {
    const view = render(<Grows open={false} on={false} />);
    view.rerender(<Grows open on={false} />);
    view.rerender(<Grows open={false} on={false} />);
    expect(column()).toHaveTextContent('gone');
    view.rerender(<Grows open />);
    view.rerender(<Grows open={false} />);
    expect(column()).toHaveTextContent('gone');
  });
});
