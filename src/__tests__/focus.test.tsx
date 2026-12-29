import { afterEach, describe, it, expect, vi } from 'vitest';
import { render, waitFor, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import App, { HomePage } from '../App';
import { focusSection, focusTarget } from '../client/focus';
import { answerWith, THREE_GAMES, threeGamesAnswer } from './helpers/wishlist';
import { graphqlFetch } from './helpers/graphqlFetch';
import { gameAnchor } from '../utils/heroCovers';

afterEach(() => {
  document.body.innerHTML = '';
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Markup built by hand, with the classes the lookups used to go by and no markers. */
function page(html: string) {
  document.body.innerHTML = html;
}

describe('focusTarget', () => {
  it('focuses the element marked with the target, whatever its classes', () => {
    page(`
      <div id="box">
        <h3 class="card-name" tabindex="-1">Styled, unmarked</h3>
        <button class="row-toggle">Styled, unmarked</button>
        <span tabindex="-1" data-focus-target="item">Marked</span>
      </div>`);
    focusTarget(document.getElementById('box')!, 'item');
    expect(document.activeElement).toHaveTextContent('Marked');
  });

  it('passes the focus options on', () => {
    page('<button data-focus-target="field">Go</button>');
    const focus = vi.spyOn(HTMLElement.prototype, 'focus');
    focusTarget(document, 'field', { preventScroll: true });
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
    focus.mockRestore();
  });

  it('leaves focus be when the container has no such target', () => {
    page('<h2 class="sec-title" tabindex="-1">Unmarked</h2><button data-focus-target="item">Other target</button>');
    expect(() => focusTarget(document, 'title')).not.toThrow();
    expect(document.activeElement).toBe(document.body);
  });
});

describe('focusSection', () => {
  it('focuses the target in the section on show once the next frame comes', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    // Both halves of the Own/Want toggle are on the page; only the one on
    // show carries the anchor.
    page(`
      <section hidden><h2 tabindex="-1" data-focus-target="title">Hidden</h2></section>
      <section id="collection"><h2 tabindex="-1" data-focus-target="title">Shown</h2></section>`);
    focusSection();
    expect(document.activeElement).toBe(document.body);
    vi.advanceTimersToNextFrame();
    expect(document.activeElement).toHaveTextContent('Shown');
  });

  it('takes another target in that section by name', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    page(`
      <section id="collection">
        <h2 tabindex="-1" data-focus-target="title">Shown</h2>
        <button data-focus-target="want-toggle">Wishlist</button>
      </section>`);
    focusSection('want-toggle');
    vi.advanceTimersToNextFrame();
    expect(document.activeElement).toHaveTextContent('Wishlist');
  });

  it('does nothing with no section on the page', () => {
    vi.useFakeTimers({ toFake: ['requestAnimationFrame'] });
    page('<h2 tabindex="-1" data-focus-target="title">Elsewhere</h2>');
    focusSection();
    expect(() => vi.advanceTimersToNextFrame()).not.toThrow();
    expect(document.activeElement).toBe(document.body);
  });
});

describe("the home page's focus targets", () => {
  function renderHome(entry: string) {
    const router = createMemoryRouter([{ element: <App />, children: [{ path: '/', element: <HomePage /> }] }], {
      initialEntries: [entry],
    });
    render(<RouterProvider router={router} />);
  }
  const marked = (el: Element, target: string) => expect(el).toHaveAttribute('data-focus-target', target);

  it('marks the section headings and the Own/Want buttons', () => {
    // They show before the games are in, so none need answer.
    vi.stubGlobal('fetch', graphqlFetch({ Games: () => new Promise(() => {}) }));
    renderHome('/');
    const section = document.getElementById('collection')!;
    marked(within(section).getByRole('heading', { level: 2, name: 'Our Collection' }), 'title');
    marked(within(section).getByRole('button', { name: 'Collection' }), 'own-toggle');
    marked(within(section).getByRole('button', { name: 'Wishlist' }), 'want-toggle');
  });

  it("marks each row's landing spot, on a shelf of two", async () => {
    const games = THREE_GAMES.slice(0, 2);
    vi.stubGlobal('fetch', graphqlFetch({ Games: () => answerWith(games.map((g) => g.slug)) }));
    renderHome('/');
    // Waits on the row's own id: a role query over the whole page, asked again and again, was slow.
    await waitFor(() => expect(document.getElementById(gameAnchor(games[0]!.slug))).not.toBeNull());
    // The section's own marks stay once its games are in.
    const targets = [...document.querySelectorAll('#collection [data-focus-target]')].map((el) =>
      el.getAttribute('data-focus-target'),
    );
    expect(targets).toEqual(expect.arrayContaining(['title', 'own-toggle', 'want-toggle']));
    for (const game of games) {
      // Scoped to the game's row: page-wide role queries per game were the slow part.
      const row = document.getElementById(gameAnchor(game.slug))!;
      // By label, not by role: a role query works out every button's name, the costly part.
      marked(within(row).getByLabelText(`More about ${game.name}`, { selector: 'button' }), 'item');
    }
  });

  it("marks every card's name in the grid", async () => {
    vi.stubGlobal('fetch', graphqlFetch({ Games: threeGamesAnswer }));
    renderHome('/?v=grid');
    await waitFor(() => expect(document.getElementById(gameAnchor(THREE_GAMES[0]!.slug))).not.toBeNull());
    for (const game of THREE_GAMES) {
      marked(within(document.getElementById(`game-${game.slug}`)!).getByText(game.name, { selector: 'h3' }), 'item');
    }
  });
});
