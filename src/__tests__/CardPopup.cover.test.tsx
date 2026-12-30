import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import type { ReactNode, ViewTransitionInstance } from 'react';
import CardPopup from '../components/CardPopup';
import { growPopup, liftRow, withCover } from '../components/growPopup';
import { stubMatchMedia } from './helpers/stubMatchMedia';
import { stubResizeObserver } from './helpers/stubResizeObserver';

/** What the pop-up's <ViewTransition> was last drawn with: jsdom runs no transition to read it. */
const drawn = vi.hoisted(() => ({
  last: {} as Record<'enter' | 'exit', string> & Record<'onEnter' | 'onExit', (t: unknown) => void>,
}));

vi.mock('react', async (load) => ({
  ...(await load()),
  ViewTransition: (props: typeof drawn.last & { children: ReactNode }) => {
    drawn.last = props;
    return props.children;
  },
}));
/** What the browser's Back runs: jsdom's own history lands its steps late. */
const back = vi.hoisted(() => ({ run: () => {} }));
vi.mock('../hooks/useBackCloses', () => ({
  useBackCloses: (_panel: unknown, onBack: () => void) => {
    back.run = onBack;
  },
}));
vi.mock('../components/growPopup', async (load) => ({ ...(await load()), growPopup: vi.fn() }));

afterEach(() => {
  cleanup();
  document.body.innerHTML = '';
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, 'startViewTransition');
});

const popup = (anchor = 'game-azul', onClose = () => {}) => (
  <CardPopup id="p" anchor={anchor} name="Azul" players="2–4" short="Tiles." kw={[]} onClose={onClose} />
);

function draw() {
  stubResizeObserver();
  stubMatchMedia(false);
  return render(popup());
}

describe('how a pop-up moves', () => {
  it('has no move of its own until it closes, when it goes back', () => {
    draw();
    expect(drawn.last).toMatchObject({ enter: 'none', exit: 'none' });
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    fireEvent.transitionEnd(screen.getByRole('dialog'));
    expect(drawn.last).toMatchObject({ enter: 'none', exit: 'sheet' });
  });

  it('grows when the change that opens it is a cover move', () => {
    document.startViewTransition = vi.fn();
    vi.stubGlobal('CSS', { supports: () => true, escape: (s: string) => s });
    stubMatchMedia(false);
    act(() => withCover(vi.fn(), 'game-azul'));
    stubResizeObserver();
    render(popup());
    expect(drawn.last).toMatchObject({ enter: 'sheet', exit: 'none' });
  });

  it('moves from and back to its own row', () => {
    draw();
    const t = {} as ViewTransitionInstance;
    drawn.last.onEnter(t);
    drawn.last.onExit(t);
    expect(vi.mocked(growPopup).mock.calls).toEqual([
      [t, 'game-azul', true],
      [t, 'game-azul', false],
    ]);
  });

  it('puts back the row it is moved to', () => {
    const row = document.body.appendChild(document.createElement('li'));
    row.id = 'game-catan';
    const view = draw();
    liftRow('game-catan', true);
    view.rerender(popup('game-catan'));
    expect(row).not.toHaveAttribute('data-lifted');
  });

  it("leaves no row lifted when the browser's Back takes it away with its own close still to be drawn", () => {
    document.startViewTransition = vi.fn();
    vi.stubGlobal('CSS', { supports: () => true, escape: (s: string) => s });
    stubResizeObserver();
    stubMatchMedia(false);
    const row = document.body.appendChild(document.createElement('li'));
    row.id = 'game-azul';
    // React holds this close while the opening runs, so the pop-up stays.
    const view = render(popup('game-azul', () => withCover(vi.fn(), 'game-azul')));
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    act(() => back.run());
    view.unmount();
    expect(row).not.toHaveAttribute('data-lifted');
    expect(document.documentElement.dataset.cover).toBeUndefined();
  });
});
