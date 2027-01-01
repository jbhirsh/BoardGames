// The Rule Helper's folding cards (#912): the way back from a full page, and showing what opened.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef, useContext } from 'react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { FoldLoading, FullPageLink, ShowInTab } from '../components/HelperFold';
import { useReopened } from '../hooks/useReopened';
import HelperFrame from '../components/HelperFrame';
import { HelperRaiseContext } from '../context/helperFrameValue';

afterEach(cleanup);

function Rules() {
  const reopened = useReopened('here');
  return (
    <>
      <output>{String(reopened)}</output>
      <FullPageLink to="/full" state={{ from: 'rules' }} reopen="here" label="Open it" />
    </>
  );
}

function routerAt(state: unknown) {
  const router = createMemoryRouter(
    [
      { path: '/rules', element: <Rules /> },
      { path: '/full', element: <FoldLoading>Full page</FoldLoading> },
    ],
    { initialEntries: [{ pathname: '/rules', search: '?p=4', state }] },
  );
  render(<RouterProvider router={router} />);
  return router;
}

const stateOf = (router: ReturnType<typeof routerAt>) =>
  (router.state.location as { state: unknown }).state as Record<string, unknown> | null;

describe('useReopened', () => {
  it('says so once, and forgets it in place, keeping the rest of the state', async () => {
    const router = routerAt({ helper: 'here', backTo: '/' });
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('true');
    expect(stateOf(router)).toEqual({ helper: undefined, backTo: '/' });
    expect(router.state.location.search).toBe('?p=4');
    expect(router.state.historyAction).toBe('REPLACE');
    expect(router.state.preventScrollReset).toBe(true);
  });

  it.each([null, { helper: 'elsewhere' }])('leaves %o alone', async (state) => {
    const router = routerAt(state);
    await act(async () => {});
    expect(screen.getByRole('status')).toHaveTextContent('false');
    expect(router.state.historyAction).toBe('POP');
    expect(stateOf(router)).toEqual(state);
  });
});

describe('the arrows to the full page', () => {
  it('mark the rules to reopen, then go, so that Back comes to them', async () => {
    const router = routerAt({ backTo: '/' });
    const moves: [string, boolean][] = [];
    const watch = router.subscribe((s) => {
      if (s.navigation.state === 'idle') moves.push([s.historyAction, s.preventScrollReset]);
    });
    act(() => {
      fireEvent.click(screen.getByRole('link', { name: 'Open it' }));
    });
    await act(async () => {});
    watch();
    expect(moves[0]).toEqual(['REPLACE', true]);
    expect(screen.getByText('Full page')).toBeInTheDocument();
    expect(router.state.location.pathname).toBe('/full');
    expect(stateOf(router)).toEqual({ from: 'rules' });
    let marked: unknown;
    const stop = router.subscribe((s) => {
      marked ??= (s.location as { state: unknown }).state;
    });
    await act(() => router.navigate(-1));
    stop();
    expect(marked).toEqual({ backTo: '/', helper: 'here' });
    expect(router.state.location.search).toBe('?p=4');
    expect(screen.getByRole('status')).toHaveTextContent('true');
  });

  it.each([{ button: 1 }, { metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }])(
    'leave a click with %o to the browser',
    async (modifier) => {
      const router = routerAt(null);
      act(() => {
        fireEvent.click(screen.getByRole('link', { name: 'Open it' }), modifier);
      });
      await act(async () => {});
      expect(router.state.location.pathname).toBe('/rules');
      expect(router.state.historyAction).toBe('POP');
    },
  );
});

/** A card whose top and bottom are given, in a tab from 100 to 500. */
function shownAt(top: number, bottom: number) {
  const scrollBy = vi.fn();
  const card = createRef<HTMLDivElement>();
  const rect = (t: number, b: number) => () => ({ top: t, bottom: b }) as DOMRect;
  render(
    <div
      data-helper-panel
      ref={(tab) => {
        if (tab) Object.assign(tab, { scrollBy, getBoundingClientRect: rect(100, 500) });
      }}
    >
      <div
        ref={(el) => {
          if (el) el.getBoundingClientRect = rect(top, bottom);
          card.current = el;
        }}
      />
      <ShowInTab card={card} />
    </div>,
  );
  return scrollBy;
}

describe('ShowInTab', () => {
  it('scrolls a card below the fold up just enough', () => {
    expect(shownAt(300, 560)).toHaveBeenCalledWith(0, 60);
  });

  it('starts a card taller than the tab at its top', () => {
    expect(shownAt(300, 900)).toHaveBeenCalledWith(0, 200);
  });

  it('brings down a card above the tab', () => {
    expect(shownAt(40, 200)).toHaveBeenCalledWith(0, -60);
  });

  it('leaves a card in view alone', () => {
    expect(shownAt(100, 500)).not.toHaveBeenCalled();
  });

  it('does nothing outside a tab', () => {
    const card = createRef<HTMLDivElement>();
    expect(() => render(<ShowInTab card={card} />)).not.toThrow();
  });
});

function Raise() {
  const raise = useContext(HelperRaiseContext);
  return (
    <button type="button" onClick={raise}>
      Raise
    </button>
  );
}

describe('raising the helper', () => {
  const frame = (column: boolean) => (
    <HelperFrame column={column} peek open onOpen={() => {}} onClose={() => {}} header={null}>
      <Raise />
    </HelperFrame>
  );

  it('takes the dock to full height, and does nothing to the column', () => {
    window.innerHeight = 800;
    const { rerender } = render(frame(false));
    const panel = () => screen.getByRole('region', { name: 'Rule Helper' });
    const half = panel().style.height;
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    expect(panel().style.height).not.toBe(half);
    rerender(frame(true));
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    rerender(frame(false));
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    expect(panel().style.height).not.toBe(half);
  });

  it('is not remembered from the column', () => {
    window.innerHeight = 800;
    const { rerender } = render(frame(true));
    fireEvent.click(screen.getByRole('button', { name: 'Raise' }));
    rerender(frame(false));
    expect(screen.getByRole('region', { name: 'Rule Helper' }).style.height).toBe('448px');
  });
});
