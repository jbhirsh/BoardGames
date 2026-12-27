import { describe, it, expect, vi, afterEach } from 'vitest';
import { cleanup, render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import GameDetail from '../components/GameDetail';
import WriteUpSheet from '../components/WriteUpSheet';
import type { DraftSection } from '../client/writeUpApi';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's draft check (#391): editing within API limits,
// per-section checks, Publish, Draft again, Close.

expect.extend(matchers);

const DRAFT: DraftSection[] = [
  { heading: 'The Idea', body: 'You are a jewel thief at a masquerade.', unsourced: [], tooLong: [] },
  { heading: 'How It Plays', body: 'Move guests, pick up gems, in 7 rounds.', unsourced: ['gems', '7'], tooLong: [] },
];

function renderSheet(handlers: Handlers = {}, { edit = true }: { edit?: boolean } = {}) {
  // Its tool ideas are read as it opens: none here, unless a test says.
  const spy = stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }), ...handlers });
  const props = {
    onPublished: vi.fn(),
    onRedrafted: vi.fn(),
    onDiscarded: vi.fn(),
    onClose: vi.fn(),
  };
  render(
    <>
      <button type="button">Review the draft</button>
      <WriteUpSheet gameId="suspicion" name="Suspicion" draft={DRAFT} {...props} />
    </>,
  );
  // It opens as the card will show it; the fields are behind Edit.
  if (edit) fireEvent.click(within(sheet()).getByRole('button', { name: 'Edit' }));
  return { spy, ...props };
}

const sheet = () => screen.getByRole('dialog', { name: 'Write-up: Suspicion' });
const button = (name: string) => within(sheet()).getByRole('button', { name });
// What the owner's buttons sent: the ideas read as it opened aside.
const sent = (spy: ReturnType<typeof stubGraphql>) =>
  operations(spy)
    .filter((op) => op.operationName !== 'ToolIdeas')
    .map((op) => [op.operationName, op.variables]);

describe('WriteUpSheet', () => {
  afterEach(() => vi.restoreAllMocks());

  it('opens as the text the card will show, its flagged words marked, with Publish and no Discard', () => {
    renderSheet({}, { edit: false });
    expect(within(sheet()).getByRole('heading', { name: 'Write-up: Suspicion' })).toHaveTextContent('Long description');
    expect(within(sheet()).getByRole('heading', { level: 3, name: 'How It Plays' })).toBeInTheDocument();
    expect(within(sheet()).getByRole('status')).toHaveTextContent('2 words aren’t in the sources');
    expect(within(sheet()).queryByLabelText('Heading')).toBeNull();
    expect(button('Publish')).toBeEnabled();
    expect(within(sheet()).queryByRole('button', { name: /discard/i })).toBeNull();
    fireEvent.click(button('Edit'));
    expect(within(sheet()).getAllByLabelText('Heading')).toHaveLength(2);
  });

  it('shows each section to edit, with its count of characters against the limit, and takes focus', () => {
    renderSheet();
    expect(sheet()).toHaveFocus();
    expect(
      within(sheet())
        .getAllByRole('group')
        .map((g) => g.querySelector('legend')?.textContent),
    ).toEqual(['Section 1', 'Section 2']);
    const heading = within(sheet()).getAllByLabelText('Heading')[0];
    expect(heading).toHaveValue('The Idea');
    expect(heading).toHaveAttribute('maxLength', '60');
    expect(within(sheet()).getAllByLabelText('Text')[1]).toHaveAttribute('maxLength', '1000');
    expect(within(sheet()).getByText('8/60')).toBeInTheDocument();
    fireEvent.change(heading, { target: { value: 'The Masquerade' } });
    expect(within(sheet()).getByText('14/60')).toBeInTheDocument();
  });

  it("shows the draft's check under its section, as a Notice, and says nothing of who wrote it", () => {
    renderSheet();
    const [first, second] = within(sheet()).getAllByRole('group');
    expect(within(first).queryByText(/^Check:/)).toBeNull();
    const check = within(second).getByText('Check: ‘gems’ and ‘7’ aren’t in the rulebook or the description.');
    expect(check.closest('.notice')).toHaveClass('notice-warning');
    expect(sheet().textContent).not.toMatch(/\bAI\b|Claude|generated/i);
  });

  it('publishes the sections as edited, trimmed by the API, and says so', async () => {
    const { spy, onPublished } = renderSheet({ PublishWriteUp: () => ({ publishWriteUp: [] }) });
    fireEvent.change(within(sheet()).getAllByLabelText('Text')[1], { target: { value: 'Move guests around.' } });
    fireEvent.click(button('Publish'));
    expect(button('Publishing…')).toBeDisabled();
    await waitFor(() => expect(onPublished).toHaveBeenCalled());
    expect(sent(spy)).toEqual([
      [
        'PublishWriteUp',
        {
          id: 'suspicion',
          sections: [
            { heading: 'The Idea', body: 'You are a jewel thief at a masquerade.' },
            { heading: 'How It Plays', body: 'Move guests around.' },
          ],
        },
      ],
    ]);
  });

  it('says what keeps a write-up from being published, sending nothing', () => {
    const { spy } = renderSheet();
    fireEvent.change(within(sheet()).getAllByLabelText('Heading')[1], { target: { value: 'The Idea' } });
    fireEvent.click(button('Publish'));
    expect(within(sheet()).getByRole('alert')).toHaveTextContent(
      'Two sections are headed “The Idea”: give each its own heading.',
    );
    expect(sent(spy)).toEqual([]);
  });

  it("shows the API's refusal and stays open with the edit", async () => {
    const { onPublished } = renderSheet({
      PublishWriteUp: () =>
        gqlError("The write-up can't be published: section 1's body holds a link.", 'INVALID_WRITE_UP'),
    });
    fireEvent.click(button('Publish'));
    const alert = await within(sheet()).findByRole('alert');
    expect(alert).toHaveTextContent("section 1's body holds a link");
    // Out of the sections, which scroll, so it is in sight beside the footer that sent it.
    expect(within(sheet()).getByRole('region', { name: 'Sections' })).not.toContainElement(alert);
    expect(onPublished).not.toHaveBeenCalled();
    expect(button('Publish')).toBeEnabled();
  });

  it('moves focus to the new section’s heading after Add, and to the one before after Remove', () => {
    renderSheet();
    const headings = () => within(sheet()).getAllByLabelText('Heading');
    fireEvent.click(button('Add a section'));
    expect(headings()[2]).toHaveFocus();
    fireEvent.click(button('Remove section 3'));
    expect(headings()[1]).toHaveFocus();
    // Removing the first, its next one is first now and takes focus.
    fireEvent.click(button('Remove section 1'));
    expect(headings()[0]).toHaveFocus();
    expect(headings()[0]).toHaveValue('How It Plays');
  });

  it('keeps a check while its word is still there, and drops it once the owner edits the word away', () => {
    renderSheet();
    const second = () => within(sheet()).getAllByRole('group')[1];
    const text = within(second()).getByLabelText('Text');
    fireEvent.change(text, { target: { value: 'Move guests, pick up gems, in seven rounds.' } });
    expect(within(second()).getByText('Check: ‘gems’ isn’t in the rulebook or the description.')).toBeInTheDocument();
    // In the heading counts too; another case doesn't.
    fireEvent.change(text, { target: { value: 'Move guests, pick up Gems.' } });
    fireEvent.change(within(second()).getByLabelText('Heading'), { target: { value: 'In 7 Rounds' } });
    expect(within(second()).getByText('Check: ‘7’ isn’t in the rulebook or the description.')).toBeInTheDocument();
    fireEvent.change(within(second()).getByLabelText('Heading'), { target: { value: 'How It Plays' } });
    expect(within(second()).queryByText(/^Check:/)).toBeNull();
  });

  it('keeps every way out shut while a call is in flight, saying so with Close disabled', async () => {
    let finish: (() => void) | undefined;
    const { onClose, onPublished } = renderSheet({
      PublishWriteUp: () =>
        new Promise((resolve) => {
          finish = () => resolve({ publishWriteUp: [] });
        }),
    });
    fireEvent.click(button('Publish'));
    expect(button('Close')).toBeDisabled();
    fireEvent.keyDown(sheet(), { key: 'Escape' });
    fireEvent.click(document.querySelector('.pick-backdrop')!);
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(finish).toBeDefined());
    finish!();
    await waitFor(() => expect(onPublished).toHaveBeenCalled());
  });

  it('adds and removes sections, from none to five', () => {
    renderSheet();
    const groups = () => within(sheet()).getAllByRole('group');
    fireEvent.click(button('Add a section'));
    fireEvent.click(button('Add a section'));
    fireEvent.click(button('Add a section'));
    expect(groups()).toHaveLength(5);
    expect(button('Add a section')).toBeDisabled();
    expect(within(groups()[4]).getByLabelText('Heading')).toHaveValue('');
    fireEvent.click(button('Remove section 1'));
    expect(within(groups()[0]).getByLabelText('Heading')).toHaveValue('How It Plays');
    // Its check goes with it, the rest keeping theirs.
    expect(within(groups()[0]).getByText(/^Check:/)).toBeInTheDocument();
    for (let i = 0; i < 3; i += 1) fireEvent.click(button('Remove section 1'));
    expect(groups()).toHaveLength(1);
    // The last one goes too: a line says what Publish does then, and Add a section has focus.
    fireEvent.click(button('Remove section 1'));
    expect(within(sheet()).queryAllByRole('group')).toHaveLength(0);
    expect(within(sheet()).getByText('No sections. Publish to discard this draft.')).toBeInTheDocument();
    expect(button('Add a section')).toHaveFocus();
  });

  it('drafts again in place, keeping the sheet open, and passes the new draft on', async () => {
    const next = [{ heading: 'Again', body: 'A second go.', unsourced: [], tooLong: [] }];
    let finish: (() => void) | undefined;
    const { onRedrafted } = renderSheet({
      DraftWriteUp: () =>
        new Promise((resolve) => {
          finish = () => resolve({ draftWriteUp: { sections: next } });
        }),
    });
    fireEvent.click(button('Draft again'));
    expect(within(sheet()).getByRole('status')).toHaveTextContent('Writing a new draft…');
    expect(within(sheet()).getAllByRole('group')[0]).toBeDisabled();
    // Once the request is in, answered.
    await waitFor(() => expect(finish).toBeDefined());
    finish!();
    await waitFor(() => expect(within(sheet()).getAllByLabelText('Heading')).toHaveLength(1));
    expect(within(sheet()).getByLabelText('Heading')).toHaveValue('Again');
    expect(onRedrafted).toHaveBeenCalledWith(next);
  });

  it("shows a refused Draft again in the API's words, keeping the sections", async () => {
    renderSheet({ DraftWriteUp: () => gqlError("Claude's spend cap is reached.", 'SPEND_LIMIT', 429) });
    fireEvent.click(button('Draft again'));
    expect(await within(sheet()).findByRole('alert')).toHaveTextContent("Claude's spend cap is reached.");
    expect(within(sheet()).getAllByRole('group')).toHaveLength(2);
  });

  it('discards the draft when Publish is pressed with every section removed', async () => {
    const { spy, onDiscarded } = renderSheet({ DiscardWriteUp: () => ({ discardWriteUp: true }) });
    fireEvent.click(button('Remove section 1'));
    fireEvent.click(button('Remove section 1'));
    fireEvent.click(button('Publish'));
    await waitFor(() => expect(onDiscarded).toHaveBeenCalled());
    expect(sent(spy)).toEqual([['DiscardWriteUp', { id: 'suspicion' }]]);
  });

  it('clears a published write-up when Publish is pressed with every section removed', async () => {
    const spy = stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }), PublishWriteUp: () => ({ publishWriteUp: [] }) });
    const onPublished = vi.fn();
    render(
      <WriteUpSheet
        gameId="suspicion"
        name="Suspicion"
        draft={DRAFT}
        published
        onPublished={onPublished}
        onRedrafted={vi.fn()}
        onDiscarded={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(within(sheet()).getByRole('button', { name: 'Edit' }));
    fireEvent.click(button('Remove section 1'));
    fireEvent.click(button('Remove section 1'));
    expect(within(sheet()).getByText('No sections. Publish to remove the write-up.')).toBeInTheDocument();
    fireEvent.click(button('Publish'));
    await waitFor(() => expect(onPublished).toHaveBeenCalledWith([]));
    expect(sent(spy)).toEqual([['PublishWriteUp', { id: 'suspicion', sections: [] }]]);
  });

  it('has no axe violations, its check and a refusal showing', async () => {
    renderSheet();
    fireEvent.change(within(sheet()).getAllByLabelText('Heading')[0], { target: { value: '' } });
    fireEvent.click(button('Publish'));
    // The sheet is portalled onto the body; color-contrast needs layout jsdom lacks (e2e/theme.spec.ts holds it).
    const results = await axe(document.body, {
      rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
    });
    expect(results).toHaveNoViolations();
  }, 30_000);

  it('has one Close, which keeps the draft, as Escape does', () => {
    const { onClose, spy } = renderSheet();
    expect(within(sheet()).getAllByRole('button', { name: /close/i })).toHaveLength(1);
    fireEvent.click(button('Close'));
    fireEvent.keyDown(sheet(), { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(2);
    expect(sent(spy)).toEqual([]);
  });
  it('names each section by its number, in the row that is hidden from screen readers', () => {
    renderSheet();
    const rows = within(sheet())
      .getAllByRole('group')
      .map((g) => g.querySelector('[aria-hidden="true"]')?.textContent);
    expect(rows).toEqual(['1Section 1', '2Section 2']);
  });

  it('shows no line above the footer until there is something to say', () => {
    renderSheet();
    expect(within(sheet()).queryByRole('status')).toBeNull();
    expect(within(sheet()).queryByRole('alert')).toBeNull();
    expect(within(sheet()).queryByText('Writing a new draft…')).toBeNull();
    expect(sheet()).toHaveAttribute('aria-busy', 'false');
  });

  it.each([
    ['Publish', 'Publishing…', 'PublishWriteUp', { publishWriteUp: [] }],
    ['Draft again', 'Drafting…', 'DraftWriteUp', { draftWriteUp: { sections: DRAFT } }],
  ])(
    'holds every control while %s runs, saying so, and frees them when it is answered',
    async (name, busy, op, answer) => {
      let finish: (value: unknown) => void = () => undefined;
      const { spy } = renderSheet({ [op]: () => new Promise((resolve) => (finish = resolve)) });
      fireEvent.click(button(name));
      expect(sheet()).toHaveAttribute('aria-busy', 'true');
      const footer = ['Publish', 'Draft again'].map((n) => (n === name ? busy : n));
      for (const label of [...footer, 'Close', 'Add a section']) expect(button(label)).toBeDisabled();
      for (const group of within(sheet()).getAllByRole('group')) expect(group).toBeDisabled();
      await waitFor(() => expect(finish).not.toBe(undefined));
      finish(answer);
      await waitFor(() => expect(sheet()).toHaveAttribute('aria-busy', 'false'));
      expect(sent(spy)).toHaveLength(1);
      expect(button('Close')).toBeEnabled();
    },
  );

  it('clears the last refusal as the next call starts', async () => {
    let finish: (value: unknown) => void = () => undefined;
    renderSheet({
      PublishWriteUp: () => gqlError('The write-up can’t be published.', 'INVALID_WRITE_UP'),
      DraftWriteUp: () => new Promise((resolve) => (finish = resolve)),
    });
    fireEvent.click(button('Publish'));
    expect(await within(sheet()).findByRole('alert')).toHaveTextContent('can’t be published');
    fireEvent.click(button('Draft again'));
    expect(await within(sheet()).findByRole('status')).toHaveTextContent('Writing a new draft…');
    expect(within(sheet()).queryByRole('alert')).toBeNull();
    finish({ draftWriteUp: { sections: DRAFT } });
    await waitFor(() => expect(sheet()).toHaveAttribute('aria-busy', 'false'));
  });

  it('does not move focus when only the text changes', () => {
    renderSheet();
    const heading = within(sheet()).getAllByLabelText('Heading')[1];
    const text = within(sheet()).getAllByLabelText('Text')[0];
    text.focus();
    fireEvent.change(heading, { target: { value: 'Elsewhere' } });
    expect(text).toHaveFocus();
  });
});

describe('WriteUpSheet, the text as the card shows it', () => {
  afterEach(() => vi.restoreAllMocks());

  function read(sections: DraftSection[], handlers: Handlers = {}, props: Record<string, never> = {}) {
    const spy = stubGraphql({ ToolIdeas: () => ({ toolIdeas: [] }), ...handlers });
    const callbacks = { onPublished: vi.fn(), onRedrafted: vi.fn(), onDiscarded: vi.fn(), onClose: vi.fn() };
    render(<WriteUpSheet gameId="suspicion" name="Suspicion" draft={sections} {...props} {...callbacks} />);
    return { spy, ...callbacks, body: within(sheet()).getByRole('heading', { level: 3 }).parentElement! };
  }
  const one = (body: string, unsourced: string[] = []): DraftSection[] => [
    { heading: 'Rules', body, unsourced, tooLong: [] },
  ];
  const section = () => within(sheet()).getByRole('heading', { level: 3 }).parentElement as HTMLElement;

  it('says what in a section is over a writing limit', () => {
    read([{ heading: 'Rules', body: 'Text.', unsourced: [], tooLong: ['23 words, over 20'] }]);
    expect(within(sheet()).getByText('23 words, over 20')).toBeInTheDocument();
  });

  it('draws a section as the pop-up will: bold words, a list and a table', () => {
    const body = 'On a turn you **draw** once:\n- Card: from the deck\n- Tile: from the bag';
    read(one(body));
    expect(section().querySelector('b')).toHaveTextContent(/^draw$/);
    expect(
      within(section())
        .getAllByRole('term')
        .map((t) => t.textContent),
    ).toEqual(['Card', 'Tile']);
    const { container } = render(<GameDetail sections={[{ heading: 'Rules', body }]} />);
    // The same words and tags under the heading: only the text size differs.
    expect(section().lastElementChild!.innerHTML).toBe(
      container.querySelector('.detail-section')!.lastElementChild!.innerHTML,
    );
  });

  it('shows stars that close no bold words as they are typed', () => {
    for (const body of ['a **dangling', 'dangling**', '2 x 3', '*one star*', '***', '*']) {
      cleanup();
      read(one(body));
      expect(section().lastElementChild!.textContent).toBe(body);
      expect(section().querySelector('b, i')).toBeNull();
    }
  });

  it('marks the flagged words, whatever characters they hold, and only in plain text', () => {
    read(one('We use C++ and (x) here, and **C++** bold, plus gems.', ['C++', '(x)', 'gems']));
    const marks = [...section().querySelectorAll('mark')].map((m) => m.textContent);
    expect(marks).toEqual(['C++', '(x)', 'gems']);
    expect(section().querySelector('b')).toHaveTextContent('C++');
    expect(section().querySelector('b mark')).toBeNull();
  });

  it('marks a flagged word in a list and in a table, where the section holds one', () => {
    read(one('Take gems:\n- one gem\n- two gems', ['gems']));
    expect([...section().querySelectorAll('mark')].map((m) => m.closest('li')?.textContent ?? 'lead')).toEqual([
      'lead',
      'two gems',
    ]);
    cleanup();
    read(one('| Round | Take |\n| 1 | gems |', ['gems']));
    expect(within(section()).getByRole('cell', { name: 'gems' }).querySelector('mark')).not.toBeNull();
  });

  it('leaves a paragraph with nothing flagged as one piece of text', () => {
    read(one('Nothing flagged here.'));
    expect(section().lastElementChild!.childNodes).toHaveLength(1);
    expect(section().querySelector('mark')).toBeNull();
  });

  it('counts the words or numbers the sources lack, each in its own way', () => {
    const banner = () => within(sheet()).queryByRole('status');
    read(one('No flags'));
    expect(banner()).toBeNull();
    cleanup();
    read(one('In 7 rounds', ['7']));
    expect(banner()).toHaveTextContent('1 number isn’t in the sources: 7');
    cleanup();
    read(one('In 77 and 8 rounds', ['77', '8']));
    expect(banner()).toHaveTextContent('2 numbers aren’t in the sources: 778');
    cleanup();
    read(one('Take a7 here', ['a7']));
    expect(banner()).toHaveTextContent('1 word isn’t in the sources: a7');
    cleanup();
    read(one('Take 7a here', ['7a']));
    expect(banner()).toHaveTextContent('1 word isn’t in the sources: 7a');
    cleanup();
    read(one('Take gems in 7 rounds', ['gems', '7']));
    expect(banner()).toHaveTextContent('2 words aren’t in the sources: gems7');
    expect(banner()!.querySelectorAll('mark')).toHaveLength(2);
  });

  it('shows no refusal until there is one, then shows it with the text kept', async () => {
    read(one('Text'), { PublishWriteUp: () => gqlError('Not publishable.', 'INVALID_WRITE_UP') });
    expect(within(sheet()).queryByRole('alert')).toBeNull();
    fireEvent.click(button('Publish'));
    expect(await within(sheet()).findByRole('alert')).toHaveTextContent('Not publishable.');
    expect(button('Publish')).toBeEnabled();
  });

  it('holds Publish while it runs, and says so', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const { spy } = read(one('Text'), { PublishWriteUp: () => new Promise((resolve) => (finish = resolve)) });
    fireEvent.click(button('Publish'));
    expect(button('Publishing…')).toBeDisabled();
    finish({ publishWriteUp: [] });
    await waitFor(() => expect(button('Publish')).toBeEnabled());
    expect(sent(spy)).toHaveLength(1);
  });

  it('has no Discard in the text either: it is Edit, then remove every section, then Publish', () => {
    read(one('Text'));
    expect(within(sheet()).queryByRole('button', { name: /discard/i })).toBeNull();
  });

  it('goes back to the text from the fields with Preview, which a running call holds', async () => {
    let finish: (value: unknown) => void = () => undefined;
    read(one('Text'), { DraftWriteUp: () => new Promise((resolve) => (finish = resolve)) });
    fireEvent.click(button('Edit'));
    fireEvent.click(button('Draft again'));
    expect(button('Preview')).toBeDisabled();
    finish({ draftWriteUp: { sections: one('Newer') } });
    await waitFor(() => expect(button('Preview')).toBeEnabled());
    fireEvent.click(button('Preview'));
    expect(within(sheet()).queryByLabelText('Heading')).toBeNull();
    expect(within(sheet()).getByText('Newer')).toBeInTheDocument();
  });

  it('is a modal dialog, with no tool ideas in it (they have their own row)', () => {
    read(one('Text'));
    expect(sheet()).toHaveAttribute('aria-modal', 'true');
    fireEvent.click(button('Edit'));
    expect(within(sheet()).queryByLabelText('Ideas for tools')).toBeNull();
  });
});

describe('leaving an edited write-up', () => {
  afterEach(() => vi.restoreAllMocks());

  it('closes at once when unedited, and asks once a word changed', () => {
    const untouched = renderSheet();
    fireEvent.click(button('Close'));
    expect(untouched.onClose).toHaveBeenCalledTimes(1);
    cleanup();
    const edited = renderSheet();
    fireEvent.change(within(sheet()).getAllByRole('textbox')[0], { target: { value: 'The Heist' } });
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(edited.onClose).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Discard edits' }));
    expect(edited.onClose).toHaveBeenCalledTimes(1);
  });

  it('closes at once after a new draft, which is saved already', async () => {
    const sections = [{ heading: 'Fresh', body: 'New words.', unsourced: [], tooLong: [] }];
    const { onClose, onRedrafted } = renderSheet({ DraftWriteUp: () => ({ draftWriteUp: { sections } }) });
    fireEvent.click(button('Draft again'));
    await waitFor(() => expect(onRedrafted).toHaveBeenCalled());
    fireEvent.click(button('Close'));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
