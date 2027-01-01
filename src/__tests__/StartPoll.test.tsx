import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router';
import PollPill from '../components/PollPill';
import StartPollSheet from '../components/StartPollSheet';
import { AuthContext } from '../context/authContextValue';
import { FilterProvider } from '../context/FilterContext';
import { initialFilterState } from '../data/initialFilterState';
import { CollectionFixture } from './helpers/GamesFixture';
import { LOADING, SHELF } from './helpers/collection';
import { gqlError, operations, stubGraphql } from './helpers/graphqlFetch';

// The owner's Poll pill and the "Start a poll" sheet it opens (#291).

function Where() {
  return <p data-testid="where">{useLocation().pathname}</p>;
}

function renderPill(
  { admin = true, ...over }: { admin?: boolean } & Partial<React.ComponentProps<typeof CollectionFixture>> = {},
  at = '/',
) {
  return render(
    <AuthContext.Provider value={{ admin, loaded: true, refresh: vi.fn(async () => {}) }}>
      <CollectionFixture {...over}>
        <MemoryRouter initialEntries={[at]}>
          <FilterProvider>
            <PollPill />
            <Routes>
              <Route path="*" element={<Where />} />
            </Routes>
          </FilterProvider>
        </MemoryRouter>
      </CollectionFixture>
    </AuthContext.Provider>,
  );
}

afterEach(() => vi.restoreAllMocks());

describe('the Poll pill', () => {
  it('is the signed-in owner’s alone, once the collection has loaded and the filters show a game', () => {
    renderPill({ admin: false });
    expect(screen.queryByRole('button', { name: 'Poll' })).toBeNull();
  });

  it('waits for the collection', () => {
    renderPill(LOADING);
    expect(screen.queryByRole('button', { name: 'Poll' })).toBeNull();
  });

  it('is not there when the filters leave no game', () => {
    renderPill({}, '/?q=zzzzzzzz');
    expect(screen.queryByRole('button', { name: 'Poll' })).toBeNull();
  });

  it('opens a sheet of every game the filters show, all ticked, as N of M', async () => {
    renderPill();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    const sheet = await screen.findByRole('dialog', { name: 'Start a poll' });
    expect(
      within(sheet).getByText(`${SHELF.length} of ${SHELF.length} games ticked. Untick any to drop.`),
    ).toBeInTheDocument();
    expect(within(sheet).getAllByRole('checkbox')).toHaveLength(SHELF.length);
    expect(within(sheet).getByLabelText('Name')).toHaveValue('Game night');
  });
});

describe('Start a poll', () => {
  it('makes the poll of the ticked games under its name, and opens its page', async () => {
    const spy = stubGraphql({ CreatePoll: () => ({ createPoll: { id: '0123456789abcdef' } }) });
    renderPill();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    const sheet = await screen.findByRole('dialog', { name: 'Start a poll' });
    const first = within(sheet).getAllByRole('checkbox')[0];
    const dropped = SHELF.find((g) => first.closest('label')!.textContent.startsWith(g.name))!;
    fireEvent.click(first);
    fireEvent.change(within(sheet).getByLabelText('Name'), { target: { value: 'Friday' } });
    expect(
      within(sheet).getByText(`${SHELF.length - 1} of ${SHELF.length} games ticked. Untick any to drop.`),
    ).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create poll' }));
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/poll/0123456789abcdef'));
    const [create] = operations(spy);
    expect(create.variables.title).toBe('Friday');
    expect([...(create.variables.games as string[])].sort()).toEqual(
      SHELF.filter((g) => g !== dropped)
        .map((g) => g.slug)
        .sort(),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('shows what went wrong and stays open', async () => {
    stubGraphql({ CreatePoll: () => gqlError('Some of those games are no longer on the shelf') });
    renderPill();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    const sheet = await screen.findByRole('dialog', { name: 'Start a poll' });
    fireEvent.click(within(sheet).getByRole('button', { name: 'Create poll' }));
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Some of those games are no longer on the shelf');
    expect(within(sheet).getByRole('button', { name: 'Create poll' })).toBeEnabled();
  });

  it('cannot start with no game ticked', async () => {
    renderPill({ collection: SHELF.slice(0, 3) });
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    const sheet = await screen.findByRole('dialog', { name: 'Start a poll' });
    const boxes = within(sheet).getAllByRole('checkbox');
    expect(boxes).toHaveLength(3);
    const create = within(sheet).getByRole('button', { name: 'Create poll' });
    for (const box of boxes) fireEvent.click(box);
    expect(create).toBeDisabled();
    fireEvent.click(boxes[0]);
    expect(create).toBeEnabled();
  });

  it('closes on Cancel', async () => {
    renderPill();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

describe('Start a poll, with more games than a poll holds', () => {
  const many = Array.from({ length: 42 }, (_, i) => ({ ...SHELF[0], slug: `game-${i}`, name: `Game ${i}` }));

  it('says how many to untick, keeps Create poll off until 40 or fewer are ticked, and then makes it', async () => {
    const spy = stubGraphql({ CreatePoll: () => ({ createPoll: { id: '0123456789abcdef' } }) });
    render(
      <MemoryRouter>
        <StartPollSheet games={many} state={initialFilterState} onClose={vi.fn()} />
      </MemoryRouter>,
    );
    const sheet = screen.getByRole('dialog', { name: 'Start a poll' });
    const create = within(sheet).getByRole('button', { name: 'Create poll' });
    expect(within(sheet).getByRole('status')).toHaveTextContent('A poll holds at most 40 games: untick 2 more.');
    expect(create).toBeDisabled();
    const boxes = within(sheet).getAllByRole('checkbox');
    fireEvent.click(boxes[0]);
    expect(within(sheet).getByRole('status')).toHaveTextContent('untick 1 more');
    fireEvent.click(boxes[1]);
    expect(within(sheet).queryByRole('status')).toBeNull();
    expect(create).toBeEnabled();
    fireEvent.click(create);
    await waitFor(() => expect(operations(spy)).toHaveLength(1));
    expect(operations(spy)[0].variables.games).toHaveLength(40);
  });
});

describe('Start a poll while it is being made', () => {
  const open = async () => {
    renderPill();
    fireEvent.click(screen.getByRole('button', { name: 'Poll' }));
    return screen.findByRole('dialog', { name: 'Start a poll' });
  };

  it('ticks every game to begin with, and unticks one on its box', async () => {
    const sheet = await open();
    const boxes = within(sheet).getAllByRole('checkbox');
    expect(boxes.map((b) => (b as HTMLInputElement).checked)).toEqual(boxes.map(() => true));
    fireEvent.click(boxes[1]);
    expect((boxes[0] as HTMLInputElement).checked).toBe(true);
    expect((boxes[1] as HTMLInputElement).checked).toBe(false);
    fireEvent.click(boxes[1]);
    expect((boxes[1] as HTMLInputElement).checked).toBe(true);
  });

  it('holds Create poll off while the request is out, and sends it once', async () => {
    let answer!: (data: unknown) => void;
    const spy = stubGraphql({
      CreatePoll: () => new Promise((resolve) => (answer = resolve)),
    });
    const sheet = await open();
    const create = within(sheet).getByRole('button', { name: 'Create poll' });
    fireEvent.click(create);
    fireEvent.click(create);
    expect(create).toBeDisabled();
    await waitFor(() => expect(operations(spy)).toHaveLength(1));
    answer({ createPoll: { id: '0123456789abcdef' } });
    await waitFor(() => expect(screen.getByTestId('where')).toHaveTextContent('/poll/0123456789abcdef'));
    expect(operations(spy)).toHaveLength(1);
  });

  it('clears an earlier error as soon as it tries again, and enables the button once it fails', async () => {
    let calls = 0;
    let finish!: () => void;
    stubGraphql({
      CreatePoll: () => {
        calls += 1;
        if (calls === 1) return gqlError('Not now');
        return new Promise<void>((resolve) => (finish = resolve)).then(() => gqlError('Still not'));
      },
    });
    const sheet = await open();
    const create = within(sheet).getByRole('button', { name: 'Create poll' });
    fireEvent.click(create);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Not now');
    expect(create).toBeEnabled();
    fireEvent.click(create);
    expect(within(sheet).queryByRole('alert')).toBeNull();
    expect(create).toBeDisabled();
    // The picture is drawn first, so the request goes a moment after the tap.
    await waitFor(() => expect(calls).toBe(2));
    finish();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('Still not');
    expect(create).toBeEnabled();
  });
});
