import { describe, it, expect, vi } from 'vitest';
import { render, screen, fireEvent, cleanup, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import GameRow from '../components/GameRow';
import { FilterProvider } from '../context/FilterContext';
import { quickGame, sevenWondersGame, deckGame, addonGame } from './testData';
import type { Game } from '../data/types';
import { SHELF } from './helpers/collection';
import { renderRouted } from './routed';

function renderRow(game: Game, isOpen = false, onToggle = vi.fn()) {
  return render(
    <MemoryRouter>
      <FilterProvider>
        <table>
          <tbody>
            <GameRow game={game} isOpen={isOpen} onToggle={onToggle} />
          </tbody>
        </table>
      </FilterProvider>
    </MemoryRouter>,
  );
}

describe('GameRow', () => {
  it("shows a version's own box art and keeps the row's cells when it is turned to", () => {
    const game: Game = {
      ...quickGame,
      img: '/art/base.webp',
      subgames: [
        {
          slug: 'v',
          kind: 'version',
          name: 'Ver Two',
          players: '3',
          min: 3,
          max: 3,
          mins: 10,
          dur: '10 min',
          short: 'v',
          yt: '',
          img: '/art/ver.webp',
        },
      ],
    };
    const { container } = renderRow(game);
    const cells = container.querySelectorAll('td').length;
    expect(container.querySelector('td img')).toHaveAttribute('src', '/art/base.webp');
    fireEvent.click(screen.getByRole('button', { name: /^Next: Ver Two/ }));
    expect(container.querySelector('td img')).toHaveAttribute('src', '/art/ver.webp');
    expect(container.querySelectorAll('td')).toHaveLength(cells);
  });

  it("shows a version's own level when it has one, and leaves the cell empty when it has none", () => {
    const sub = (weight?: number) => ({
      slug: 'v',
      kind: 'version' as const,
      name: 'Ver Two',
      players: '3',
      min: 3,
      max: 3,
      mins: 10,
      dur: '10 min',
      short: 'v',
      yt: '',
      ...(weight === undefined ? {} : { weight }),
    });
    const flip = (weight?: number) => {
      cleanup();
      const { container } = renderRow({ ...quickGame, weight: 3.4, subgames: [sub(weight)] });
      fireEvent.click(screen.getByRole('button', { name: /^Next: Ver Two/ }));
      return container.querySelector('td.col-diff')!;
    };
    expect(flip(1.4).textContent).toContain('Light');
    expect(flip(undefined)).toBeEmptyDOMElement();
  });

  it('renders game name', () => {
    renderRow(quickGame);
    expect(screen.getByText('Quick Game')).toBeInTheDocument();
  });

  it('renders player count and duration pill', () => {
    renderRow(quickGame);
    expect(screen.getByText('2\u20134')).toBeInTheDocument();
    expect(screen.getByText('10 min')).toBeInTheDocument();
  });

  it('calls onToggle when clicking the row', () => {
    const onToggle = vi.fn();
    renderRow(quickGame, false, onToggle);
    const row = screen.getByText('Quick Game').closest('tr')!;
    fireEvent.click(row);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });

  it('has a labelled button that opens its pop-up once, and shows the pop-up only while open', () => {
    const onToggle = vi.fn();
    const { rerender } = renderRow(quickGame, false, onToggle);
    const opener = screen.getByRole('button', { name: 'More about Quick Game' });
    expect(opener).toHaveAttribute('aria-expanded', 'false');
    expect(opener).toHaveAttribute('aria-haspopup', 'dialog');
    expect(screen.queryByRole('dialog')).toBeNull();
    fireEvent.click(opener);
    expect(onToggle).toHaveBeenCalledTimes(1);
    rerender(
      <MemoryRouter>
        <FilterProvider>
          <table>
            <tbody>
              <GameRow game={quickGame} isOpen onToggle={onToggle} />
            </tbody>
          </table>
        </FilterProvider>
      </MemoryRouter>,
    );
    expect(screen.getByRole('button', { name: 'More about Quick Game' })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('dialog', { name: 'About Quick Game' })).toBeInTheDocument();
  });

  it('renders expanded content when isOpen', () => {
    renderRow(quickGame, true);
    expect(screen.getByText('How to Play')).toBeInTheDocument();
  });

  it('clicking duration pill dispatches SET_DURATION', () => {
    const onToggle = vi.fn();
    renderRow(quickGame, false, onToggle);
    fireEvent.click(screen.getByText('10 min'));
    // stopPropagation keeps the click from opening the row.
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('renders keyword pills and clicking them dispatches', () => {
    const onToggle = vi.fn();
    renderRow(quickGame, false, onToggle);
    const pill = screen.getByRole('button', { name: /Cards/ });
    expect(pill).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(pill);
    expect(pill).toHaveAttribute('aria-pressed', 'true');
    expect(onToggle).not.toHaveBeenCalled();
  });

  it('points Rules at the add-on the players filter admits the game through', () => {
    const catan = SHELF.find((g) => g.slug === 'catan')!;
    render(
      <MemoryRouter initialEntries={['/?p=5']}>
        <FilterProvider>
          <table>
            <tbody>
              <GameRow game={catan} isOpen onToggle={vi.fn()} />
            </tbody>
          </table>
        </FilterProvider>
      </MemoryRouter>,
    );
    // The row's Play and the pop-up's both go to the add-on's page.
    for (const link of screen.getAllByRole('link', { name: 'Play Catan' })) {
      expect(link).toHaveAttribute('href', '/rules/catan/5-6-player-extension');
    }
  });

  it('ends the row with a small Play at the right for a game with a rulebook, and none without', () => {
    renderRow(sevenWondersGame);
    const row = document.querySelector('tr.game-row') as HTMLElement;
    const cell = row.querySelector('td.col-actions')!;
    expect(within(cell as HTMLElement).getByRole('link', { name: 'Play 7 Wonders' })).toHaveAttribute(
      'href',
      '/rules/7-wonders',
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    cleanup();
    renderRow({ ...quickGame, rules: '' });
    expect(document.querySelector('td.col-actions')!.children).toHaveLength(0);
  });

  it('pins Play at the bottom of the pop-up for a game with a rulebook, and shows none without', () => {
    renderRow(sevenWondersGame, true);
    const popup = screen.getByRole('dialog');
    expect(within(popup).getByRole('link', { name: 'Play 7 Wonders' })).toHaveAttribute('href', '/rules/7-wonders');
    expect(within(popup).queryByRole('link', { name: /Score|Word Checker|YouTube/ })).not.toBeInTheDocument();
    cleanup();
    renderRow({ ...quickGame, rules: '' }, true);
    expect(within(screen.getByRole('dialog')).getAllByRole('link')).toEqual([
      within(screen.getByRole('dialog')).getByRole('link', { name: `History of ${quickGame.name}` }),
    ]);
  });

  it('renders Play link to /rules/slug when game has rules', () => {
    renderRow(quickGame);
    expect(screen.getByRole('link', { name: 'Play Quick Game' })).toHaveAttribute('href', '/rules/quick-game');
  });

  it('clicking Play link does not trigger row toggle', () => {
    const onToggle = vi.fn();
    renderRow(quickGame, false, onToggle);
    fireEvent.click(screen.getByRole('link', { name: 'Play Quick Game' }));
    expect(onToggle).not.toHaveBeenCalled();
  });

  it.each([['Play 7 Wonders', sevenWondersGame, '/rules/7-wonders']])(
    "marks the pop-up's %s link as leaving the list, so the page's Back returns to it",
    (name, game, pathname) => {
      const router = renderRouted(
        <FilterProvider>
          <table>
            <tbody>
              <GameRow game={game} isOpen onToggle={vi.fn()} />
            </tbody>
          </table>
        </FilterProvider>,
      );
      fireEvent.click(within(screen.getByRole('dialog')).getByRole('link', { name }));
      expect(router.state.location).toMatchObject({ pathname, state: { fromList: true } });
    },
  );

  it('turns the pop-up to each game inside it, with dots under its text', () => {
    renderRow(deckGame, true);
    const pop = within(screen.getByRole('dialog'));
    expect(pop.queryByRole('heading', { name: 'Games in this deck' })).not.toBeInTheDocument();
    expect(within(pop.getByRole('group', { name: 'Versions' })).getAllByRole('button')).toHaveLength(
      deckGame.subgames!.length + 1,
    );
    expect(pop.queryByRole('button', { name: /^(Previous|Next):/ })).not.toBeInTheDocument();
    fireEvent.click(within(pop.getByRole('group', { name: 'Versions' })).getAllByRole('button')[1]);
    expect(pop.getByRole('heading', { level: 2, name: deckGame.subgames![0].name })).toBeInTheDocument();
  });

  it('plays the rulebook of the page the pop-up is turned to', () => {
    renderRow(addonGame, true);
    const pop = within(screen.getByRole('dialog'));
    fireEvent.click(within(pop.getByRole('group', { name: 'Versions' })).getAllByRole('button')[1]);
    const sub = addonGame.subgames![0];
    expect(pop.getByRole('link', { name: `Play ${addonGame.name}` })).toHaveAttribute(
      'href',
      sub.rules ? `/rules/${addonGame.slug}/${sub.slug}` : expect.stringContaining(`/rules/${addonGame.slug}`),
    );
  });

  it('builds the pop-up only once the row is open', () => {
    renderRow(deckGame, false);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('has no add-ons tag: the cover says what a game holds', () => {
    for (const game of [addonGame, deckGame, quickGame]) {
      renderRow(game);
      expect(document.querySelector('.sub-tag')).toBeNull();
      cleanup();
    }
  });

  it('tags an expansion’s page as one, and has no dots without any', () => {
    renderRow(addonGame, true);
    fireEvent.click(
      within(within(screen.getByRole('dialog')).getByRole('group', { name: 'Versions' })).getAllByRole('button')[1],
    );
    expect(within(screen.getByRole('dialog')).getByText('expansion')).toBeInTheDocument();
    cleanup();
    renderRow(quickGame, true);
    expect(screen.queryByRole('group', { name: 'Versions' })).not.toBeInTheDocument();
  });

  it('leaves the section out when none of the games inside fit the filters', () => {
    render(
      <MemoryRouter initialEntries={['/?p=9']}>
        <FilterProvider>
          <table>
            <tbody>
              <GameRow game={deckGame} isOpen onToggle={vi.fn()} />
            </tbody>
          </table>
        </FilterProvider>
      </MemoryRouter>,
    );
    expect(screen.queryByRole('group', { name: 'Versions' })).not.toBeInTheDocument();
  });
});
