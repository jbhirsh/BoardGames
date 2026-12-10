import { describe, it, expect } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import BackLink from '../components/BackLink';
import { cameFromPage, FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';

describe('BackLink, exactly', () => {
  it('names a game’s tool page only from the start of the path', () => {
    renderRouted(<BackLink />, ['/rules/score/ticket'], '/rules/score/:slug');
    expect(screen.getByRole('link', { name: '← Back to The Game Room' })).toHaveAttribute('href', '/');
  });

  it('keeps its own target when it has one, whatever page opened it', () => {
    renderRouted(
      <BackLink to="/rules/card-deck" label="Card Deck" />,
      ['/rules/catan', { pathname: '/first/go-fish', state: cameFromPage('/rules/catan') }],
      '/first/:slug',
    );
    expect(screen.getByRole('link', { name: '← Card Deck' })).toHaveAttribute('href', '/rules/card-deck');
  });

  it('links on to the deck when the first entry opened the game, with nothing to go back to', () => {
    const router = renderRouted(
      <BackLink to="/rules/card-deck" label="Card Deck" />,
      [{ pathname: '/rules/card-deck/go-fish', state: { ...FROM_LIST, fromDeck: true } }],
      '/rules/card-deck/:part',
    );
    act(() => {
      fireEvent.click(screen.getByRole('link', { name: '← Card Deck' }));
    });
    expect(router.state.historyAction).toBe('PUSH');
    expect(router.state.location.pathname).toBe('/rules/card-deck');
  });

  it('steps back in history, and only that, to the page that opened a tool', () => {
    const router = renderRouted(
      <BackLink />,
      ['/rules/catan', { pathname: '/first/catan', state: cameFromPage('/rules/catan') }],
      '/first/:slug',
    );
    let notCancelled = true;
    act(() => {
      notCancelled = fireEvent.click(screen.getByRole('link', { name: '← Back' }));
    });
    expect(notCancelled).toBe(false);
    expect(router.state.historyAction).toBe('POP');
    expect(router.state.location.pathname).toBe('/rules/catan');
  });

  it('goes to the rules page when a tool was reached with nothing behind it', () => {
    const router = renderRouted(<BackLink />, ['/first/catan'], '/first/:slug');
    let notCancelled = true;
    act(() => {
      notCancelled = fireEvent.click(screen.getByRole('link', { name: '← Back' }));
    });
    expect(notCancelled).toBe(false);
    expect(router.state.historyAction).toBe('PUSH');
    expect(router.state.location.pathname).toBe('/rules/catan');
  });
});
