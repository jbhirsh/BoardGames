import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import AddGameSheet from '../components/AddGameSheet';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// "Suggest a game" on a poll: BGG search with details, asking first name
// until known.

const WINGSPAN = {
  id: 266192,
  name: 'Wingspan',
  year: 2019,
  players: '1–5',
  dur: '1 hr 10 min',
  desc: 'Birds.',
  img: 'https://example.test/wingspan.jpg',
};
const BARE = { id: 7, name: 'Bare', year: null, players: '2', dur: '', desc: '', img: null };

function renderSheet(
  handlers: Handlers = {},
  known: string | null = null,
  onAdd?: (id: number, name: string) => Promise<string | null>,
) {
  const spy = stubGraphql({ SearchPollGames: () => ({ searchPollGames: [WINGSPAN, BARE] }), ...handlers });
  const add = vi.fn(onAdd ?? (() => Promise.resolve(null)));
  const onClose = vi.fn();
  render(<AddGameSheet name={known} onAdd={add} onClose={onClose} />);
  const sheet = screen.getByRole('dialog', { name: 'Suggest a game' });
  return { spy, add, onClose, sheet };
}

const search = (sheet: HTMLElement, query: string) => {
  fireEvent.change(within(sheet).getByLabelText('Search'), { target: { value: query } });
  fireEvent.click(within(sheet).getByRole('button', { name: 'Search' }));
};

const searched = (spy: ReturnType<typeof stubGraphql>) =>
  operations(spy)
    .filter((o) => o.operationName === 'SearchPollGames')
    .map((o) => o.variables);

describe('AddGameSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('says what it is for, and offers a Close', () => {
    const { sheet, onClose } = renderSheet();
    expect(within(sheet).getByRole('heading', { name: 'Suggest a game' })).toBeInTheDocument();
    expect(
      within(sheet).getByText('Search BoardGameGeek for a game of yours. Everyone with the link can tick it.'),
    ).toBeInTheDocument();
    fireEvent.click(within(sheet).getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('asks for the first name only until it is known, and starts from the known one', async () => {
    const asking = renderSheet();
    const field = within(asking.sheet).getByLabelText('Your first name (optional)');
    expect(field).toHaveValue('');
    expect(field).toHaveAttribute('maxlength', '30');
    expect(field).toHaveAttribute('autocomplete', 'given-name');
    expect(field).toHaveClass('h-11');
    cleanup();
    // Known: no field, and the name is used as it is.
    const known = renderSheet({}, 'Dana');
    expect(within(known.sheet).queryByLabelText('Your first name (optional)')).not.toBeInTheDocument();
    search(known.sheet, 'wing');
    fireEvent.click(await within(known.sheet).findByRole('button', { name: 'Add Wingspan' }));
    await waitFor(() => expect(known.onClose).toHaveBeenCalledTimes(1));
    expect(known.add).toHaveBeenCalledWith(266192, 'Dana');
  });

  it('bounds the search box and labels it for a phone keyboard', () => {
    const { sheet } = renderSheet();
    const box = within(sheet).getByLabelText('Search');
    expect(box).toHaveAttribute('type', 'search');
    expect(box).toHaveAttribute('maxlength', '80');
    expect(box).toHaveAttribute('enterkeyhint', 'search');
    expect(box).toHaveClass('flex-1', 'h-11');
    expect(within(sheet).getByRole('button', { name: 'Search' })).toHaveClass('w-24!', 'flex-none');
  });

  it('keeps Search off until the query holds two characters besides spaces', () => {
    const { sheet } = renderSheet();
    const button = within(sheet).getByRole('button', { name: 'Search' });
    const box = within(sheet).getByLabelText('Search');
    expect(button).toBeDisabled();
    fireEvent.change(box, { target: { value: 'a' } });
    expect(button).toBeDisabled();
    fireEvent.change(box, { target: { value: '  a  ' } });
    expect(button).toBeDisabled();
    fireEvent.change(box, { target: { value: 'ab' } });
    expect(button).toBeEnabled();
  });

  it('searches on Search only, with the query trimmed, and cancels the form submit', async () => {
    const { sheet, spy } = renderSheet();
    const box = within(sheet).getByLabelText('Search');
    fireEvent.change(box, { target: { value: '  wing  ' } });
    // Typing sends nothing.
    expect(searched(spy)).toEqual([]);
    expect(fireEvent.submit(box.closest('form')!)).toBe(false);
    await within(sheet).findByRole('list', { name: 'Search results' });
    expect(searched(spy)).toEqual([{ query: 'wing' }]);
  });

  it('shows the search under way on the button, and runs one search at a time', async () => {
    let finish!: (answer: unknown) => void;
    const { sheet, spy } = renderSheet({ SearchPollGames: () => new Promise((resolve) => (finish = resolve)) });
    search(sheet, 'wing');
    const button = await within(sheet).findByRole('button', { name: '…' });
    expect(button).toBeDisabled();
    // A submit that gets past the disabled button (Enter in the box) is turned away.
    fireEvent.submit(within(sheet).getByLabelText('Search').closest('form')!);
    finish({ searchPollGames: [WINGSPAN] });
    await within(sheet).findByRole('list', { name: 'Search results' });
    expect(searched(spy)).toHaveLength(1);
    expect(within(sheet).getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('shows each result in full: photo, name, year, players, time and description', async () => {
    const { sheet } = renderSheet();
    search(sheet, 'wing');
    const list = await within(sheet).findByRole('list', { name: 'Search results' });
    const [first, second] = within(list).getAllByRole('listitem');
    const img = first.querySelector('img')!;
    expect(img).toHaveAttribute('src', WINGSPAN.img);
    expect(img).toHaveAttribute('alt', '');
    expect(img).toHaveAttribute('loading', 'lazy');
    expect(within(first).getByText('Wingspan', { exact: false })).toHaveTextContent('Wingspan (2019)');
    expect(within(first).getByText('(2019)')).toHaveClass('text-text3');
    expect(within(first).getByText('1–5 players · 1 hr 10 min')).toBeInTheDocument();
    const desc = within(first).getByText('Birds.');
    expect(desc.tagName).toBe('P');
    expect(desc).not.toHaveClass('line-clamp-2');
    // No photo, year, time or description: nothing stands in for them but a blank matte.
    expect(second.querySelector('img')).toBeNull();
    expect(second.querySelector('span[aria-hidden="true"]')).toHaveClass('size-16', 'bg-art-matte');
    expect(second).toHaveTextContent('Bare2 players');
    expect(second.querySelector('p')).toBeNull();
    expect(second.querySelector('span.text-text3')).toBeNull();
    expect(first.querySelector('span[aria-hidden="true"]')).toBeNull();
    const add = within(first).getByRole('button', { name: 'Add Wingspan' });
    expect(add).toHaveClass('h-10!', 'w-18!', 'flex-none');
    expect(add).toHaveTextContent(/^Add$/);
  });

  it('says nothing about results before a search, or beside a list of them', async () => {
    const { sheet } = renderSheet();
    const none = 'BoardGameGeek has no game by that name.';
    expect(within(sheet).queryByText(none)).not.toBeInTheDocument();
    expect(within(sheet).queryByRole('list', { name: 'Search results' })).not.toBeInTheDocument();
    search(sheet, 'wing');
    await within(sheet).findByRole('list', { name: 'Search results' });
    expect(within(sheet).queryByText(none)).not.toBeInTheDocument();
  });

  it('says when BoardGameGeek has no game by that name, and shows a refusal instead', async () => {
    let attempt = 0;
    const { sheet } = renderSheet({
      SearchPollGames: () =>
        ++attempt === 1 ? { searchPollGames: [] } : gqlError('BoardGameGeek didn’t answer.', 'UNAVAILABLE', 503),
    });
    search(sheet, 'zzzz');
    expect(await within(sheet).findByText('BoardGameGeek has no game by that name.')).toBeInTheDocument();
    expect(within(sheet).queryByRole('list', { name: 'Search results' })).not.toBeInTheDocument();
    search(sheet, 'wing');
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('BoardGameGeek didn’t answer.');
    // The empty answer's note goes with the refusal; the refusal's stays until the next search.
    expect(within(sheet).queryByText('BoardGameGeek has no game by that name.')).not.toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Search' })).toBeEnabled();
  });

  it('clears the last refusal when the next search starts', async () => {
    let finish!: (answer: unknown) => void;
    let attempt = 0;
    const { sheet } = renderSheet({
      SearchPollGames: () =>
        ++attempt === 1
          ? gqlError('BoardGameGeek didn’t answer.', 'UNAVAILABLE', 503)
          : new Promise((r) => (finish = r)),
    });
    search(sheet, 'wing');
    expect(await within(sheet).findByRole('alert')).toBeInTheDocument();
    search(sheet, 'wing');
    await within(sheet).findByRole('button', { name: '…' });
    expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
    finish({ searchPollGames: [] });
    expect(await within(sheet).findByText('BoardGameGeek has no game by that name.')).toBeInTheDocument();
  });

  it('refuses a name that is not a first name, saying what one may hold, and sends nothing', async () => {
    const { sheet, add } = renderSheet();
    search(sheet, 'wing');
    const button = await within(sheet).findByRole('button', { name: 'Add Wingspan' });
    fireEvent.change(within(sheet).getByLabelText('Your first name (optional)'), { target: { value: '-Dana' } });
    fireEvent.click(button);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent(
      "Use a first name: letters, numbers, spaces and . ' - (up to 30), or leave it blank.",
    );
    expect(add).not.toHaveBeenCalled();
    expect(button).toBeEnabled();
    // 31 characters and a mark it may not hold are no name either.
    const field = within(sheet).getByLabelText('Your first name (optional)');
    for (const bad of ['D'.repeat(31), 'Dana!']) {
      fireEvent.change(field, { target: { value: bad } });
      fireEvent.click(button);
      expect(add).not.toHaveBeenCalled();
    }
  });

  it.each(['', '   '])('adds anonymously when the name is left blank (%j)', async (blank) => {
    const { sheet, add, onClose } = renderSheet();
    search(sheet, 'wing');
    const button = await within(sheet).findByRole('button', { name: 'Add Wingspan' });
    fireEvent.change(within(sheet).getByLabelText('Your first name (optional)'), { target: { value: blank } });
    fireEvent.click(button);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledWith(266192, '');
  });

  it('asks nothing of a friend who voted anonymously, and adds under no name', async () => {
    const { sheet, add, onClose } = renderSheet({}, '');
    expect(within(sheet).queryByLabelText('Your first name (optional)')).toBeNull();
    search(sheet, 'wing');
    fireEvent.click(await within(sheet).findByRole('button', { name: 'Add Wingspan' }));
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledWith(266192, '');
  });

  it('starts the field from the name this browser gave before', () => {
    render(<AddGameSheet name={null} remembered="Dana" onAdd={() => Promise.resolve(null)} onClose={() => {}} />);
    expect(screen.getByLabelText('Your first name (optional)')).toHaveValue('Dana');
  });

  it('adds under the name trimmed, however long a name may be, and closes', async () => {
    const { sheet, add, onClose } = renderSheet();
    search(sheet, 'wing');
    const button = await within(sheet).findByRole('button', { name: 'Add Wingspan' });
    fireEvent.change(within(sheet).getByLabelText('Your first name (optional)'), {
      target: { value: ` ${'D'.repeat(30)} ` },
    });
    fireEvent.click(button);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledTimes(1);
    expect(add).toHaveBeenCalledWith(266192, 'D'.repeat(30));
  });

  it('holds every button while one add runs, marks its own, and clears the last refusal as it starts', async () => {
    let finish!: (problem: string | null) => void;
    let attempt = 0;
    const { sheet, add, onClose } = renderSheet({}, 'Dana', () =>
      ++attempt === 1 ? Promise.resolve('That game is already in the poll.') : new Promise((r) => (finish = r)),
    );
    search(sheet, 'wing');
    const wingspan = await within(sheet).findByRole('button', { name: 'Add Wingspan' });
    const bare = within(sheet).getByRole('button', { name: 'Add Bare' });
    fireEvent.click(wingspan);
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('That game is already in the poll.');
    // Refused: the sheet stays, nothing is left busy, and the list is still there.
    expect(onClose).not.toHaveBeenCalled();
    expect(wingspan).toBeEnabled();
    expect(bare).toBeEnabled();
    expect(wingspan).toHaveTextContent(/^Add$/);
    fireEvent.click(wingspan);
    await waitFor(() => expect(wingspan).toHaveTextContent('…'));
    expect(wingspan).toBeDisabled();
    expect(bare).toBeDisabled();
    expect(bare).toHaveTextContent(/^Add$/);
    expect(within(sheet).getByRole('button', { name: 'Search' })).toBeDisabled();
    expect(within(sheet).queryByRole('alert')).not.toBeInTheDocument();
    finish(null);
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1));
    expect(add).toHaveBeenCalledTimes(2);
    expect(wingspan).toBeEnabled();
  });
});
