import { describe, it, expect } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import BackLink from '../components/BackLink';
import { backToPage, cameFromDeck, cameFromList, cameFromPage, FROM_LIST } from '../utils/fromList';
import { renderRouted } from './routed';

const LIST = '/?p=4&d=30';
const back = () => screen.getByRole('link', { name: /^← The Game Room$/ });

/** BackLink on a rules page, with the filtered list one step behind it. */
function renderBackLink(state?: unknown) {
  return renderRouted(<BackLink />, [LIST, { pathname: '/rules/catan', state }], '/rules/:slug');
}

describe("BackLink from a game's tool page", () => {
  it('just says Back when the page it came from is not a rules page', () => {
    renderRouted(
      <BackLink />,
      ['/', { pathname: '/first/catan', state: cameFromPage('/elsewhere/rules/catan') }],
      '/first/:slug',
    );
    expect(screen.getByRole('link', { name: '← Back' })).toHaveAttribute('href', '/elsewhere/rules/catan');
  });

  it('just says Back for a game the collection does not hold', () => {
    renderRouted(<BackLink />, ['/', '/score/no-such-game'], '/score/:slug');
    expect(screen.getByRole('link', { name: '← Back' })).toHaveAttribute('href', '/rules/no-such-game');
  });

  it('goes back to the rules page that opened it, and names the game', () => {
    const router = renderRouted(
      <BackLink />,
      ['/rules/catan', { pathname: '/first/catan', state: cameFromPage('/rules/catan') }],
      '/first/:slug',
    );
    const link = screen.getByRole('link', { name: '← Catan' });
    expect(link).toHaveAttribute('href', '/rules/catan');
    act(() => {
      fireEvent.click(link);
    });
    expect(router.state.location.pathname).toBe('/rules/catan');
  });

  it.each(['score', 'first', 'timer'])(
    "goes back to the game's own page from its %s page, whatever opened it",
    (tool) => {
      renderRouted(<BackLink />, ['/', `/${tool}/ticket-to-ride`], `/${tool}/:slug`);
      expect(screen.getByRole('link', { name: '← Ticket to Ride' })).toHaveAttribute('href', '/rules/ticket-to-ride');
    },
  );

  it.each([undefined, null, { backTo: 'https://evil.example' }, { backTo: '//evil.example' }, { backTo: 3 }])(
    'ignores a back page that is not a path of the app (state %j)',
    (state) => {
      expect(backToPage(state)).toBeUndefined();
    },
  );
});

describe('BackLink on a deck game', () => {
  const deckBack = (state?: unknown) =>
    renderRouted(
      <BackLink to="/rules/card-deck" label="Card Deck" />,
      ['/rules/card-deck', { pathname: '/rules/card-deck/go-fish', state }],
      '/rules/card-deck/:part',
    );

  it('goes back in history when the overview opened it, so the overview is not stacked twice', () => {
    const router = deckBack({ ...FROM_LIST, fromDeck: true });
    act(() => {
      fireEvent.click(screen.getByRole('link', { name: '← Card Deck' }));
    });
    expect(router.state.historyAction).toBe('POP');
    expect(router.state.location.pathname).toBe('/rules/card-deck');
  });

  it('links to the deck, with no arrival to bounce back to, when reached any other way', () => {
    const router = deckBack(FROM_LIST);
    act(() => {
      fireEvent.click(screen.getByRole('link', { name: '← Card Deck' }));
    });
    expect(router.state.historyAction).toBe('PUSH');
    expect(router.state.location.pathname).toBe('/rules/card-deck');
    const { state } = router.state.location as { state: unknown };
    expect(cameFromList(state)).toBe(false);
  });

  it.each([undefined, null, {}, { fromDeck: 'yes' }])('does not take state %j for the overview', (state) => {
    expect(cameFromDeck(state)).toBe(false);
  });
});

describe('BackLink', () => {
  it('is a real link to the home page', () => {
    renderBackLink(FROM_LIST);
    expect(back()).toHaveAttribute('href', '/');
    expect(back()).toHaveClass('back-link');
  });

  it('goes back to the list as it was left when the page was reached from it', () => {
    const router = renderBackLink(FROM_LIST);
    act(() => {
      fireEvent.click(back());
    });
    expect(router.state.historyAction).toBe('POP');
    expect(router.state.location.pathname).toBe('/');
    expect(router.state.location.search).toBe('?p=4&d=30');
  });

  it.each([undefined, null, { fromList: 'yes' }])(
    'goes to the home page when the page was reached another way (state %j)',
    (state) => {
      // A deep link or a fresh launch: the entry behind it is not the list.
      const router = renderBackLink(state);
      act(() => {
        fireEvent.click(back());
      });
      expect(router.state.historyAction).toBe('PUSH');
      expect(router.state.location.pathname).toBe('/');
      expect(router.state.location.search).toBe('');
    },
  );

  it.each([
    ['a middle click', { button: 1 }],
    ['a ctrl-click', { ctrlKey: true }],
    ['a cmd-click', { metaKey: true }],
    ['a shift-click', { shiftKey: true }],
    ['an alt-click', { altKey: true }],
  ])('leaves %s to the browser, to open the home page fresh', (_, init) => {
    const router = renderBackLink(FROM_LIST);
    const click = fireEvent.click(back(), init);
    // Not cancelled, so the browser opens the link; history is untouched.
    expect(click).toBe(true);
    expect(router.state.location.pathname).toBe('/rules/catan');
  });
});

describe('cameFromList', () => {
  it('is true only for the state a list link carries', () => {
    expect(cameFromList(FROM_LIST)).toBe(true);
    expect(cameFromList({ fromList: true, other: 1 })).toBe(true);
    expect(cameFromList({ fromList: 1 })).toBe(false);
    expect(cameFromList({})).toBe(false);
    expect(cameFromList(null)).toBe(false);
    expect(cameFromList(undefined)).toBe(false);
  });
});
