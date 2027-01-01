import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import SetupCard from '../components/SetupCard';
import type { Game } from '../data/types';
import type { SetupCardState } from '../hooks/useSetupCard';
import type { SetupLine } from '../data/setupTypes';

afterEach(cleanup);

const game = {
  id: 'g',
  slug: 'g',
  name: 'Game',
  rules: '/g.pdf',
  moreRules: [{ slug: 'ext', label: 'Ext', pdf: '/ext.pdf' }],
} as unknown as Game;

const line = (id: string, text: SetupLine['text'], part?: string): SetupLine => ({
  id,
  text,
  page: 3,
  quote: 'q',
  ...(part === undefined ? {} : { part }),
});

function state(over: Partial<SetupCardState> = {}): SetupCardState {
  const lines = [line('a', ['Do the first thing.']), line('b', ['Then ', { n: '4' }, ' of the second.'])];
  return {
    card: {
      counts: [2, 3],
      tags: {},
      lines: (n: number) => (n === 2 ? lines : [...lines, line('c', ['Third.'])]),
    },
    open: true,
    players: 2,
    picking: false,
    hasLevels: false,
    experienced: false,
    setExperienced: vi.fn(),
    lines,
    ticked: new Set<string>(),
    done: false,
    toggle: vi.fn(),
    close: vi.fn(),
    choose: vi.fn(),
    tick: vi.fn(),
    ...over,
  } as SetupCardState;
}

const view = (props: Partial<Parameters<typeof SetupCard>[0]> & { setup: SetupCardState }) =>
  render(
    <MemoryRouter>
      <SetupCard game={game} readerFailed={false} onOpen={vi.fn()} {...props} />
    </MemoryRouter>,
  );

describe('SetupCard lines', () => {
  it('draws a ticked line struck through with a filled box, and an open one plain', () => {
    view({ setup: state({ ticked: new Set(['a']) }) });
    const [done, open] = screen.getAllByRole('checkbox');
    expect(done).toHaveAttribute('aria-checked', 'true');
    expect(done?.querySelector('span[aria-hidden]')?.className).toContain('bg-blue-fill');
    expect(done?.querySelector('span:not([aria-hidden])')?.className).toContain('line-through');
    expect(open?.querySelector('span[aria-hidden]')?.className).toContain('bg-surface');
    expect(open?.querySelector('span:not([aria-hidden])')?.className).not.toContain('line-through');
    expect(open?.querySelector('span:not([aria-hidden])')?.className).toContain('text-text');
  });

  it('shows no lines until a count is known', () => {
    view({ setup: state({ players: null }) });
    expect(screen.queryAllByRole('checkbox')).toHaveLength(0);
    expect(screen.getByText('How many are playing?')).toBeInTheDocument();
  });

  it('shows the words of a pick as plain text where the game has no picker', () => {
    const setup = state({ lines: [line('p', ['Then ', { pick: 'Pick a player' }, ' to start.'])] });
    view({ setup });
    expect(screen.getByRole('checkbox')).toHaveTextContent('Then Pick a player to start.');
    expect(screen.queryByRole('button', { name: /Pick a player/ })).toBeNull();
    expect(screen.getByRole('checkbox').parentElement?.getAttribute('role')).not.toBe('presentation');
  });

  it('keeps a line with no Pick a player a plain checkbox, and puts no button under the steps', () => {
    const setup = state();
    view({ setup, whoStarts: { to: '/first', state: null } });
    for (const box of screen.getAllByRole('checkbox')) expect(box).not.toHaveAttribute('aria-label');
    expect(screen.queryByRole('button', { name: /Pick a player/ })).toBeNull();
  });
});

describe('SetupCard page chips', () => {
  it('draws a page chip only for a line that has a page in a rulebook the game has', () => {
    const noPage: SetupLine = { id: 'n', text: ['No page.'], quote: 'q' };
    const strayBook = line('s', ['Stray book.'], 'nowhere');
    const setup = state({ lines: [line('a', ['Paged.']), noPage, strayBook] });
    view({ setup });
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    const chips = screen.getAllByRole('link');
    expect(chips).toHaveLength(1);
    expect(chips[0]).toHaveAttribute('href', '/g.pdf#page=3');
    expect(chips[0]).toHaveTextContent('p.3');
  });
});

describe('SetupCard a line with Pick a player', () => {
  const picky = () =>
    state({ lines: [line('p', ['Then ', { pick: 'Pick a player' }, ' to start ', { n: '2' }, '.'])] });

  it('ticks from its box and from a tap on its words, but not from the button', () => {
    const setup = picky();
    view({ setup, whoStarts: { to: '/first', state: null } });
    const box = screen.getByRole('checkbox', { name: 'Then Pick a player to start 2.' });
    fireEvent.click(box);
    expect(setup.tick).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText(/to start/));
    expect(setup.tick).toHaveBeenCalledTimes(2);
    expect(setup.tick).toHaveBeenLastCalledWith('p');
    fireEvent.click(screen.getByRole('button', { name: 'Pick a player' }));
    expect(setup.tick).toHaveBeenCalledTimes(2);
  });

  it('gives the button the words its line has for it', () => {
    const setup = state({ lines: [line('p', [{ pick: 'Decide which team' }, ' goes first.'])] });
    view({ setup, whoStarts: { to: '/first', state: null } });
    expect(screen.getByRole('checkbox', { name: 'Decide which team goes first.' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Decide which team' })).toBeInTheDocument();
  });

  it('keeps the button from reaching the card behind it', () => {
    const setup = picky();
    const behind = vi.fn();
    render(
      <MemoryRouter>
        <div role="presentation" onClick={behind}>
          <SetupCard
            game={game}
            readerFailed={false}
            onOpen={vi.fn()}
            setup={setup}
            whoStarts={{ to: '/first', state: null }}
          />
        </div>
      </MemoryRouter>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Pick a player' }));
    expect(behind).not.toHaveBeenCalled();
  });
});

describe('SetupCard count picker', () => {
  it('is there where the count changes the lines, unless the page fixes it', () => {
    view({ setup: state() });
    expect(screen.getByRole('group', { name: 'Players' })).toBeInTheDocument();
    cleanup();
    view({ setup: state(), fixedCount: true });
    expect(screen.queryByRole('group', { name: 'Players' })).toBeNull();
  });

  it('is left out where every count reads the same', () => {
    const same = [line('a', ['Same.'])];
    const setup = state({ card: { counts: [2, 3], tags: {}, lines: () => same }, lines: same });
    view({ setup });
    expect(screen.queryByRole('group', { name: 'Players' })).toBeNull();
  });

  it('presses the chosen count and chooses another', () => {
    const setup = state();
    view({ setup });
    const group = screen.getByRole('group', { name: 'Players' });
    expect(within(group).getByRole('button', { name: '2' })).toHaveAttribute('aria-pressed', 'true');
    expect(within(group).getByRole('button', { name: '3' })).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(within(group).getByRole('button', { name: '3' }));
    expect(setup.choose).toHaveBeenCalledWith(3);
  });
});

describe('SetupCard levels', () => {
  it('chooses between new players and experienced', () => {
    const setup = state({ hasLevels: true, experienced: true });
    view({ setup });
    fireEvent.click(screen.getByRole('button', { name: 'New players' }));
    expect(setup.setExperienced).toHaveBeenLastCalledWith(false);
    fireEvent.click(screen.getByRole('button', { name: 'Experienced' }));
    expect(setup.setExperienced).toHaveBeenLastCalledWith(true);
  });

  it('shows no choice for a card without levels', () => {
    view({ setup: state() });
    expect(screen.queryByRole('group', { name: 'Setup for' })).toBeNull();
  });
});

describe('SetupCard which box', () => {
  const choice = (items: { part?: string; label: string }[], current: string | undefined) => ({
    ask: 'Which box?',
    items,
    current,
    onPick: vi.fn(),
  });

  it('asks only where there are two or more', () => {
    view({ setup: state(), bookChoice: choice([{ label: 'Base' }], undefined) });
    expect(screen.queryByRole('group', { name: 'Which box?' })).toBeNull();
  });

  it('numbers the boxes, presses the current one and picks another', () => {
    const bookChoice = choice([{ label: 'Base' }, { part: 'ext', label: 'Extension' }], 'ext');
    view({ setup: state(), bookChoice });
    const group = screen.getByRole('group', { name: 'Which box?' });
    const base = within(group).getByRole('button', { name: 'Base' });
    const ext = within(group).getByRole('button', { name: 'Extension' });
    expect(base).toHaveTextContent('1');
    expect(ext).toHaveTextContent('2');
    expect(base).toHaveAttribute('aria-pressed', 'false');
    expect(ext).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(base);
    expect(bookChoice.onPick).toHaveBeenCalledWith(undefined);
    fireEvent.click(ext);
    expect(bookChoice.onPick).toHaveBeenLastCalledWith('ext');
  });

  it('keys each box by its own part', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    view({
      setup: state(),
      bookChoice: choice(
        [
          { part: 'a', label: 'A' },
          { part: 'b', label: 'B' },
          { part: 'c', label: 'C' },
        ],
        'a',
      ),
    });
    expect(err).not.toHaveBeenCalled();
    err.mockRestore();
  });
});

describe('SetupCard, a step with several sources', () => {
  it('draws a 44px chip for each source and for a lone one, and opens the one pressed', () => {
    const onOpen = vi.fn();
    const many: SetupLine = { ...line('a', ['Do the first thing.']), more: [{ page: 7, quote: 'Second.' }] };
    view({ setup: state({ lines: [many, line('b', ['Then.'])] }), onOpen });
    const [first, second, lone] = screen.getAllByRole('link');
    expect(first).toHaveTextContent('p.3');
    expect(second).toHaveTextContent('p.7');
    expect(first).toHaveClass('h-11');
    expect(second).toHaveClass('h-11');
    expect(lone).toHaveClass('h-11');
    fireEvent.click(second);
    expect(onOpen).toHaveBeenCalledWith({ page: 7, quote: 'Second.' });
  });
});

describe('SetupCard, a step with no source', () => {
  it('draws no chip and no column for it, and names a tab’s rulebook on its chip', () => {
    const bare: SetupLine = { id: 'a', text: ['Free step.'] };
    const tabbed: SetupLine = { ...line('b', ['Tab step.'], 'ext') };
    view({
      setup: state({
        card: { counts: [2], tags: { ext: 'Ext' }, lines: () => [bare, tabbed] },
        lines: [bare, tabbed],
      }),
    });
    const items = screen.getAllByRole('listitem');
    expect(within(items[0]).queryByRole('link')).toBeNull();
    expect(items[0].querySelector('.flex-col')).toBeNull();
    expect(within(items[1]).getByRole('link')).toHaveTextContent('Ext p.3');
  });
});

describe('SetupCard a line with a list', () => {
  const listed = (over: Partial<SetupCardState> = {}) =>
    state({ lines: [line('l', ['**First round.** Place:\n- ', { n: '1' }, ' road\n- 1 city'])], ...over });

  it('draws the list beside a box that is its own button, named by the whole step', () => {
    const setup = listed();
    view({ setup });
    const box = screen.getByRole('checkbox', { name: 'First round. Place: 1 road, 1 city' });
    expect(within(box).queryByRole('list')).toBeNull();
    expect(screen.getAllByRole('listitem').map((l) => l.textContent)).toEqual([
      expect.stringContaining('First round. Place:'),
      '1 road',
      '1 city',
    ]);
    expect(screen.getByText('First round.')).toHaveClass('font-semibold', 'text-text');
    fireEvent.click(box);
    fireEvent.click(screen.getByText('1 city'));
    expect(setup.tick).toHaveBeenCalledTimes(2);
    expect(setup.tick).toHaveBeenLastCalledWith('l');
  });

  it('dims all of it once ticked, bold words included', () => {
    view({ setup: listed({ ticked: new Set(['l']) }) });
    expect(screen.getByText('First round.')).not.toHaveClass('text-text');
    expect(screen.getByText('1 city').closest('.line-through')).toHaveClass('text-text3');
  });

  it('keeps a line with only bold words a plain checkbox', () => {
    view({ setup: state({ lines: [line('b', ['**First round.** Place 1 road.'])] }) });
    expect(screen.getByRole('checkbox')).toHaveTextContent('First round. Place 1 road.');
  });
});
