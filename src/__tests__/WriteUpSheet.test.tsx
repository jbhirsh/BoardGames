import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { axe } from 'vitest-axe';
import * as matchers from 'vitest-axe/matchers';
import WriteUpSheet from '../components/WriteUpSheet';
import type { DraftSection } from '../client/writeUpApi';
import { gqlError, operations, stubGraphql, type Handlers } from './helpers/graphqlFetch';

// The owner's check of a drafted write-up (#391): editing it within the
// API's limits, the draft's check under its section, and Publish, Draft
// again, Discard and Close.

expect.extend(matchers);

const DRAFT: DraftSection[] = [
  { heading: 'The Idea', body: 'You are a jewel thief at a masquerade.', unsourced: [] },
  { heading: 'How It Plays', body: 'Move guests, pick up gems, in 7 rounds.', unsourced: ['gems', '7'] },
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
      <WriteUpSheet gameId="suspicion" name="Suspicion" draft={DRAFT} toolsNote={null} {...props} />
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

  it('opens as the text the card will show, its flagged words marked, with Publish and a small Discard draft', () => {
    renderSheet({}, { edit: false });
    expect(within(sheet()).getByRole('heading', { name: 'Write-up: Suspicion' })).toHaveTextContent('Long description');
    expect(within(sheet()).getByRole('heading', { level: 4, name: 'How It Plays' })).toBeInTheDocument();
    expect(within(sheet()).getByRole('status')).toHaveTextContent('2 words aren’t in the sources');
    expect(within(sheet()).queryByLabelText('Heading')).toBeNull();
    expect(button('Publish')).toBeEnabled();
    expect(button('Discard draft')).toBeEnabled();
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
    const { onClose, onDiscarded } = renderSheet({
      DiscardWriteUp: () =>
        new Promise((resolve) => {
          finish = () => resolve({ discardWriteUp: true });
        }),
    });
    fireEvent.click(button('Discard'));
    expect(button('Close')).toBeDisabled();
    fireEvent.keyDown(sheet(), { key: 'Escape' });
    fireEvent.click(document.querySelector('.pick-backdrop')!);
    expect(onClose).not.toHaveBeenCalled();
    await waitFor(() => expect(finish).toBeDefined());
    finish!();
    await waitFor(() => expect(onDiscarded).toHaveBeenCalled());
  });

  it('adds and removes sections, from one to five', () => {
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
    expect(button('Remove section 1')).toBeDisabled();
  });

  it('drafts again in place, keeping the sheet open, and passes the new draft on', async () => {
    const next = [{ heading: 'Again', body: 'A second go.', unsourced: [] }];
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

  it('discards the draft', async () => {
    const { spy, onDiscarded } = renderSheet({ DiscardWriteUp: () => ({ discardWriteUp: true }) });
    fireEvent.click(button('Discard'));
    await waitFor(() => expect(onDiscarded).toHaveBeenCalled());
    expect(sent(spy)).toEqual([['DiscardWriteUp', { id: 'suspicion' }]]);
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
});
