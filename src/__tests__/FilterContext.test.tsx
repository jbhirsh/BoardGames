import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent, act } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation, useNavigate } from 'react-router';
import { FilterProvider } from '../context/FilterContext';
import { useFilter } from '../context/useFilter';

function LocationProbe() {
  const loc = useLocation();
  return <div data-testid="url">{loc.pathname + loc.search}</div>;
}

function FilterControls() {
  const { state, dispatch } = useFilter();
  const navigate = useNavigate();
  return (
    <>
      <button onClick={() => dispatch({ type: 'SET_DURATION', payload: 15 })}>quick</button>
      <button onClick={() => dispatch({ type: 'SET_PLAYERS', payload: 4 })}>four</button>
      <button onClick={() => dispatch({ type: 'TOGGLE_KEYWORD', payload: 'strategy' })}>strategy</button>
      <button onClick={() => dispatch({ type: 'CLEAR_ALL' })}>clear</button>
      <button onClick={() => void navigate('/?d=30&p=6')}>push-different-url</button>
      <div data-testid="state-duration">{state.duration}</div>
      <div data-testid="state-players">{String(state.players)}</div>
    </>
  );
}

function renderProvider(initialPath = '/') {
  return render(
    <MemoryRouter initialEntries={[initialPath]}>
      <FilterProvider>
        <FilterControls />
        <LocationProbe />
        <Routes>
          <Route path="*" element={null} />
        </Routes>
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('FilterProvider URL sync', () => {
  it('hydrates state from the initial URL', () => {
    renderProvider('/?d=15&p=4');
    // URL preserved on mount because state already matches it.
    expect(screen.getByTestId('url').textContent).toBe('/?d=15&p=4');
  });

  it('writes filter changes to location.search', async () => {
    renderProvider('/');
    expect(screen.getByTestId('url').textContent).toBe('/');

    await act(() => Promise.resolve(fireEvent.click(screen.getByText('quick'))));
    expect(screen.getByTestId('url').textContent).toBe('/?d=15');

    await act(() => Promise.resolve(fireEvent.click(screen.getByText('four'))));
    expect(screen.getByTestId('url').textContent).toBe('/?d=15&p=4');
  });

  it('clears the query when all filters are removed', async () => {
    renderProvider('/?d=15&p=4');
    expect(screen.getByTestId('url').textContent).toBe('/?d=15&p=4');

    await act(() => Promise.resolve(fireEvent.click(screen.getByText('clear'))));
    expect(screen.getByTestId('url').textContent).toBe('/');
  });

  it('hydrates state when the URL changes externally (browser back / pushed URL)', () => {
    renderProvider('/?d=15&p=4');
    expect(screen.getByTestId('state-duration').textContent).toBe('15');
    expect(screen.getByTestId('state-players').textContent).toBe('4');

    act(() => {
      fireEvent.click(screen.getByText('push-different-url'));
    });

    // State should now reflect the new URL, not get reverted back to the old filters.
    expect(screen.getByTestId('url').textContent).toBe('/?d=30&p=6');
    expect(screen.getByTestId('state-duration').textContent).toBe('30');
    expect(screen.getByTestId('state-players').textContent).toBe('6');
  });

  it('dispatch wins and navigate params are dropped when both fire in the same handler', async () => {
    // A caller dispatching a filter and navigating in one commit: checks
    // effect ordering between refs and both sync effects.
    function DualAction() {
      const { dispatch } = useFilter();
      const navigate = useNavigate();
      return (
        <button
          onClick={() => {
            dispatch({ type: 'SET_DURATION', payload: 60 });
            void navigate('/?p=3');
          }}
        >
          dual
        </button>
      );
    }

    render(
      <MemoryRouter initialEntries={['/']}>
        <FilterProvider>
          <DualAction />
          <FilterControls />
          <LocationProbe />
          <Routes>
            <Route path="*" element={null} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>,
    );

    await act(() => Promise.resolve(fireEvent.click(screen.getByText('dual'))));

    // The wroteUrlRef guard lets dispatch win: state writes the URL first,
    // skipping HYDRATE. Lossy: the navigation's p=3 is dropped, so don't mix
    // dispatch and navigate.
    expect(screen.getByTestId('url').textContent).toBe('/?d=60');
    expect(screen.getByTestId('state-duration').textContent).toBe('60');
    expect(screen.getByTestId('state-players').textContent).toBe('0');
  });

  it('does not sync URL when on a non-home route', () => {
    render(
      <MemoryRouter initialEntries={['/rules/catan']}>
        <FilterProvider>
          <FilterControls />
          <LocationProbe />
          <Routes>
            <Route path="/rules/:slug" element={<div>rules</div>} />
          </Routes>
        </FilterProvider>
      </MemoryRouter>,
    );

    expect(screen.getByTestId('url').textContent).toBe('/rules/catan');

    act(() => {
      fireEvent.click(screen.getByText('quick'));
    });

    // URL unchanged — filter state updates but we only sync on '/'
    expect(screen.getByTestId('url').textContent).toBe('/rules/catan');
  });
});
