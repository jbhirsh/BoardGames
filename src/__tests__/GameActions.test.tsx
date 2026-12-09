import { describe, it, expect, vi } from 'vitest';
import { cleanup, fireEvent, screen, within } from '@testing-library/react';
import GameActions from '../components/GameActions';
import { FilterProvider } from '../context/FilterContext';
import { quickGame, bananagramsGame, sevenWondersGame } from './testData';
import type { Game } from '../data/types';
import { renderRouted } from './routed';

const mysterium: Game = { ...quickGame, name: 'Mysterium', slug: 'mysterium' };

function renderActions(game: Game, variant: 'card' | 'row', onOuter = vi.fn(), iconsOnly = false) {
  // The row's click handler stands in for the list row the bar sits in.
  const router = renderRouted(
    <FilterProvider>
      <table>
        <tbody>
          <tr onClick={onOuter}>
            <td data-testid="cell">
              <GameActions game={game} variant={variant} iconsOnly={iconsOnly} />
            </td>
          </tr>
        </tbody>
      </table>
    </FilterProvider>,
  );
  const bar = screen.getByTestId('cell').firstElementChild as HTMLElement;
  const names = () =>
    within(bar)
      .getAllByRole('link')
      .map((a) => a.getAttribute('aria-label') ?? a.textContent!.trim());
  return { router, bar, names, onOuter };
}

describe('GameActions', () => {
  it.each(['card', 'row'] as const)(
    "on a %s, puts Rules first, then the game's own tools, then its video",
    (variant) => {
      expect(renderActions(sevenWondersGame, variant).names()).toEqual([
        'Play 7 Wonders',
        'Score',
        'Watch 7 Wonders tutorial on YouTube',
      ]);
    },
  );

  it('keeps its tool labels on show unless told to draw icons only', () => {
    renderRouted(
      <FilterProvider>
        <GameActions game={sevenWondersGame} variant="card" />
      </FilterProvider>,
    );
    expect(screen.getByText('Score')).not.toHaveClass('sr-only');
    cleanup();
    renderActions(sevenWondersGame, 'card', vi.fn(), true);
    expect(screen.getByText('Score')).toHaveClass('sr-only');
  });

  it('offers the word checker on its game only', () => {
    expect(renderActions(bananagramsGame, 'card').names()).toEqual([
      'Play Bananagrams',
      'Word Checker',
      'Watch Bananagrams tutorial on YouTube',
    ]);
  });

  it('offers only Rules and the video to a game with no tools', () => {
    expect(renderActions(quickGame, 'row').names()).toEqual([
      'Play Quick Game',
      'Watch Quick Game tutorial on YouTube',
    ]);
  });

  it("sits in the card's footer, its links with tooltips", () => {
    const { bar } = renderActions(sevenWondersGame, 'card');
    expect(bar).toHaveClass('card-foot-end');
    expect(within(bar).getByRole('link', { name: 'Score' })).toHaveAttribute('title', 'Score Calculator');
    expect(within(bar).getByRole('link', { name: /YouTube/ })).toHaveAttribute('title', 'Watch Tutorial');
  });

  it('closes an open row without tooltips', () => {
    const { bar } = renderActions(bananagramsGame, 'row');
    expect(bar).toHaveClass('row-expand-foot');
    expect(within(bar).getByRole('link', { name: 'Word Checker' })).not.toHaveAttribute('title');
    expect(within(bar).getByRole('link', { name: /YouTube/ })).not.toHaveAttribute('title');
  });

  it.each([
    ['Score', sevenWondersGame, '/score/7-wonders'],
    ['Word Checker', bananagramsGame, '/word-checker'],
  ])('opens the %s page as leaving the list, without toggling the row', (name, game, pathname) => {
    const { router, onOuter } = renderActions(game, 'row');
    fireEvent.click(screen.getByRole('link', { name }));
    expect(router.state.location).toMatchObject({ pathname, state: { fromList: true } });
    expect(onOuter).not.toHaveBeenCalled();
  });

  it("offers a game's table timer, between its tools and its video", () => {
    expect(renderActions(mysterium, 'row').names()).toEqual([
      'Play Mysterium',
      'Timer',
      'Watch Mysterium tutorial on YouTube',
    ]);
  });

  it('opens the Timer page as leaving the list, without toggling the row', () => {
    const { router, onOuter } = renderActions(mysterium, 'row');
    fireEvent.click(screen.getByRole('link', { name: 'Timer' }));
    expect(router.state.location).toMatchObject({ pathname: '/timer/mysterium', state: { fromList: true } });
    expect(onOuter).not.toHaveBeenCalled();
  });

  it.each([
    [sevenWondersGame, 'Score', 'Score Calculator'],
    [mysterium, 'Timer', 'Table Timer'],
    [bananagramsGame, 'Word Checker', 'Word Checker'],
  ] as const)('gives %#: the %s link a tooltip on a card, and none on a row', (game, name, tip) => {
    const card = renderActions(game, 'card');
    expect(within(card.bar).getByRole('link', { name })).toHaveAttribute('title', tip);
    cleanup();
    const row = renderActions(game, 'row');
    expect(within(row.bar).getByRole('link', { name })).not.toHaveAttribute('title');
  });

  it('keeps the words of Score, Timer and Word Checker for a screen reader when icons only', () => {
    for (const [game, name] of [
      [sevenWondersGame, 'Score'],
      [mysterium, 'Timer'],
      [bananagramsGame, 'Word Checker'],
    ] as const) {
      const full = renderActions(game, 'card');
      const link = within(full.bar).getByRole('link', { name });
      expect(within(link).getByText(name)).not.toHaveAttribute('class');
      expect(link.querySelector('svg')).not.toBeNull();
      cleanup();
      const slim = renderActions(game, 'card', vi.fn(), true);
      const slimLink = within(slim.bar).getByRole('link', { name });
      expect(within(slimLink).getByText(name)).toHaveClass('sr-only');
      slim.router.dispose();
      cleanup();
    }
  });

  it('fills Rules and leaves the rest quiet, at one size', () => {
    const { bar } = renderActions(sevenWondersGame, 'card');
    const rules = within(bar).getByRole('link', { name: 'Play 7 Wonders' });
    const score = within(bar).getByRole('link', { name: 'Score' });
    expect(rules).toHaveClass('rules-btn', 'rules-btn--primary', 'bg-blue-fill', 'text-on-fill', 'font-semibold');
    expect(rules).not.toHaveClass('bg-surface');
    expect(score).toHaveClass('rules-btn', 'bg-surface', 'text-text2', 'font-medium', 'h-8');
    expect(score).not.toHaveClass('rules-btn--primary');
    expect(score).not.toHaveClass('bg-blue-fill');
    for (const a of [rules, score]) expect(a).toHaveClass('[&_svg]:size-3.5', 'rounded-lg', 'border');
  });

  it('opens the video in a new tab, named for the game, without toggling the row', () => {
    const { bar, onOuter } = renderActions(quickGame, 'row');
    const video = within(bar).getByRole('link', { name: 'Watch Quick Game tutorial on YouTube' });
    expect(video).toHaveAttribute('href', expect.stringContaining('youtube.com'));
    expect(video).toHaveAttribute('target', '_blank');
    expect(video).toHaveClass('row-yt');
    fireEvent.click(video);
    expect(onOuter).not.toHaveBeenCalled();
  });
});
