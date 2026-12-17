import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import PageHeader from '../components/PageHeader';
import { RulesFallback } from '../components/RouteFallback';
import Popover from '../components/Popover';
import { useConfirm } from '../components/ConfirmSheet';
import TokenPad from '../components/TokenPad';
import { ArrowRightIcon } from '../components/TimerIcons';
import GameCard from '../components/GameCard';
import GameLine from '../components/GameLine';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { headerActionsClass } from '../components/sharedClasses';
import { CollectionFixture } from './helpers/GamesFixture';
import { addonGame, quickGame } from './testData';
import { renderRouted } from './routed';
import { removeLast } from './helpers/removeLast';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
});

describe('PageHeader, its band and its art', () => {
  const art = { img: '/art/x.webp', name: 'Catan', imgEdge: '#336699' };
  const row = () => (document.querySelector('header') as HTMLElement).querySelector('.rules-title-row') as HTMLElement;

  it('tints the band from the art’s edge colour, and is plain without one', () => {
    renderRouted(<PageHeader title="Catan" desc="Trade" art={art} />);
    expect(row()).toHaveClass('rounded-panel', 'p-4');
    expect(row().style.backgroundImage).not.toBe('');
    cleanup();
    renderRouted(<PageHeader title="Catan" desc="Trade" art={{ ...art, imgEdge: undefined }} />);
    expect(row()).not.toHaveClass('rounded-panel');
    cleanup();
    renderRouted(<PageHeader title="Catan" desc="Trade" art />);
    expect(row()).not.toHaveClass('rounded-panel');
  });

  it('never paints the matte grey behind the header, with or without a tint', () => {
    renderRouted(<PageHeader title="Catan" desc="Trade" art={art} />);
    expect(row()).not.toHaveClass('bg-art-matte');
    cleanup();
    renderRouted(<PageHeader title="Catan" desc="Trade" art={{ ...art, imgEdge: undefined }} />);
    expect(row()).not.toHaveClass('bg-art-matte');
    expect(row().style.backgroundImage).toBe('');
  });

  it('holds the art’s place with a grey box when it is a bare yes or has no picture, and shows a picture when it has one', () => {
    renderRouted(<PageHeader title="Catan" desc="Trade" art />);
    expect(screen.queryByRole('img')).toBeNull();
    expect((document.querySelector('header') as HTMLElement).querySelector('div.rules-box-art')).not.toBeNull();
    cleanup();
    renderRouted(<PageHeader title="Catan" desc="Trade" art={{ name: 'Catan' }} />);
    expect(screen.queryByRole('img')).toBeNull();
    expect((document.querySelector('header') as HTMLElement).querySelector('div.rules-box-art')).not.toBeNull();
    cleanup();
    renderRouted(<PageHeader title="Catan" desc="Trade" art={art} />);
    expect(screen.getByRole('img', { name: 'Catan box art' })).toHaveAttribute('src', '/art/x.webp');
  });
});

describe('RulesFallback, room for the buttons', () => {
  const at = (path: string) => {
    renderRouted(<RulesFallback />, [path], '/rules/:slug/:part?');
    const buttons = [...(document.querySelector('header') as HTMLElement).querySelectorAll('.rules-chat-toggle')];
    return buttons[0]!.parentElement!.className;
  };

  it('counts a tutorial and the rule helper as two, laid in a row', () => {
    expect(at('/rules/catan')).toBe(headerActionsClass(2));
  });

  it('counts a score calculator as a third button, and the word checker likewise', () => {
    expect(at('/rules/7-wonders')).toBe(headerActionsClass(3));
    cleanup();
    expect(at('/rules/bananagrams')).toBe(headerActionsClass(3));
  });
});

describe('Popover, as it is first painted', () => {
  const measured: Record<string, string>[] = [];
  const spyOnMeasure = (width: number) => {
    measured.length = 0;
    vi.stubGlobal('innerWidth', width);
    vi.stubGlobal('innerHeight', 800);
    const snap = function (this: HTMLElement) {
      if (this.getAttribute('role') === 'group')
        measured.push({
          position: this.style.position,
          top: this.style.top,
          left: this.style.left,
          width: this.style.width,
          maxWidth: this.style.maxWidth,
        });
      return 40;
    };
    vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(snap);
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(snap);
    vi.spyOn(HTMLButtonElement.prototype, 'getBoundingClientRect').mockReturnValue({
      left: 10,
      top: 100,
      bottom: 120,
      right: 30,
      width: 20,
      height: 20,
      x: 10,
      y: 100,
      toJSON: () => ({}),
    });
  };
  const open = (quiet: boolean) => {
    render(
      <Popover className="w" buttonClassName={() => 'b'} label="List" title="The list" trigger="+" quiet={quiet}>
        <p>body</p>
      </Popover>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'List' }));
  };

  it('is measured at the width it will have, wherever the window is', () => {
    spyOnMeasure(1000);
    open(false);
    expect(measured[0]).toEqual({ position: 'fixed', top: '0px', left: '0px', width: '260px', maxWidth: '' });
    cleanup();
    spyOnMeasure(200);
    open(false);
    expect(measured[0]!.width).toBe('184px');
  });

  it('is measured as wide as its text when quiet, held to the window', () => {
    spyOnMeasure(1000);
    open(true);
    expect(measured[0]).toEqual({
      position: 'fixed',
      top: '0px',
      left: '0px',
      width: 'max-content',
      maxWidth: '260px',
    });
    cleanup();
    spyOnMeasure(200);
    open(true);
    expect(measured[0]!.maxWidth).toBe('184px');
    expect(screen.getByRole('group').style.width).toBe('max-content');
    expect(screen.getByRole('group').style.maxWidth).toBe('184px');
  });
});

describe('ConfirmSheet, the line under the title', () => {
  function Host({ body }: { body?: string }) {
    const { ask, dialog } = useConfirm();
    return (
      <>
        <button type="button" onClick={() => ask({ title: 'Sure?', body, yes: 'Yes', run: () => {} })}>
          Ask
        </button>
        {dialog}
      </>
    );
  }

  it('is a paragraph when there is one, and nothing when there is not', () => {
    render(<Host body="Every score is cleared." />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByText('Every score is cleared.').tagName).toBe('P');
    cleanup();
    render(<Host />);
    fireEvent.click(screen.getByRole('button', { name: 'Ask' }));
    expect(screen.getByRole('dialog').querySelectorAll('p')).toHaveLength(0);
  });
});

describe('TokenPad, taking a player away', () => {
  it('goes back to two players’ tokens, so the hearts to win are the two-player six', () => {
    render(
      <MemoryRouter>
        <TokenPad game="love-letter" />
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Add player' }));
    removeLast();
    fireEvent.click(screen.getByRole('button', { name: 'Start' }));
    expect(screen.getByRole('group', { name: 'Player 1 has 0 of 6 tokens' })).toBeInTheDocument();
    expect(screen.queryByRole('group', { name: /Player 3/ })).toBeNull();
    expect((JSON.parse(localStorage.getItem('gameroom:score:love-letter')!) as { tokens: number[] }).tokens).toEqual([
      0, 0,
    ]);
  });
});

describe('TimerIcons', () => {
  it('draws the right arrow the card’s Play uses', () => {
    const { container } = render(<ArrowRightIcon />);
    expect(container.querySelector('path')?.getAttribute('d')).toBe('M3 8h10M9 4l4 4-4 4');
  });
});

describe('the owner’s pencil on a card and a line', () => {
  const asOwner = (ui: React.ReactElement) =>
    render(
      <MemoryRouter>
        <AuthContext.Provider value={{ admin: true, loaded: true, refresh: async () => {} }}>
          <CollectionFixture>
            <FilterProvider>{ui}</FilterProvider>
          </CollectionFixture>
        </AuthContext.Provider>
      </MemoryRouter>,
    );

  it('opens the edit sheet on the card’s game', () => {
    asOwner(<GameCard game={quickGame} />);
    fireEvent.click(screen.getByRole('button', { name: `Edit ${quickGame.name}` }));
    expect(screen.getByRole('dialog', { name: `Edit ${quickGame.name}` })).toBeInTheDocument();
  });

  it('opens the edit sheet on the line’s game', () => {
    asOwner(
      <ul>
        <GameLine game={quickGame} isOpen={false} onToggle={vi.fn()} />
      </ul>,
    );
    fireEvent.click(screen.getByRole('button', { name: `Edit ${quickGame.name}` }));
    expect(screen.getByRole('dialog', { name: `Edit ${quickGame.name}` })).toBeInTheDocument();
  });

  it('marks a game on its way with a calendar, and a game on the shelf with none', () => {
    asOwner(<GameCard game={quickGame} />);
    expect(screen.queryByRole('button', { name: /arriving/ })).toBeNull();
    cleanup();
    asOwner(<GameCard game={{ ...quickGame, arriving: '' }} />);
    expect(screen.getByRole('button', { name: `${quickGame.name}: arriving soon` })).toBeInTheDocument();
  });

  it('tags a game inside it with its kind on the card, when its name does not already say', () => {
    asOwner(<GameCard game={addonGame} />);
    expect(screen.queryByText('expansion')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Next: Big Box/ }));
    expect(screen.getByText('expansion')).toBeInTheDocument();
  });
});
